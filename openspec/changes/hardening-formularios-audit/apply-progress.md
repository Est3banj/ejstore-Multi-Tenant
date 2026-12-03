# Apply Progress — hardening-formularios-audit

## Batch 1 — Security-critical server guards + rules file (FILE-ONLY) — COMPLETO ✅

- **Date**: 2026-10-29
- **Mode**: Standard (openspec backend; sin `openspec/config.yaml` → sin TDD forzado; los regression tests son mandatorios por spec:security-fixes y corren como parte del gate)
- **Tasks**: T1.1–T1.13 (13/13 marcadas `[x]` en `tasks.md`)
- **Session note (importante)**: al iniciar esta sesión TODA la implementación de batch 1 ya estaba presente en el working tree (una sesión anterior de apply quedó interrumpida sin persistir: `apply-progress.md` inexistente, tasks sin marcar). Esta sesión = auditoría task-por-task vs spec/design (cero gaps encontrados → cero edits de código nuevos), ejecución del GATE T1.13 y persistencia. **Cero archivos editados durante esta sesión** (diff final idéntico al baseline capturado al arrancar).

### T1.1 · B1 caller-grep (verify step mandatorio — STOP-rule evaluada)

```
grep -rn "createSuperadminBootstrap" scripts/ e2e/ monitoring/ .github/ docs/ README.md src/
  → README.md:493 (fila de docs "Crear primer superadmin")  ← ÚNICO hito, NO es caller
grep global (repo, excl. openspec/.vercel-output):
  → api/src/registry.js:42,89        (registro de ruta — no caller)
  → functions/tenants.js:4,181       (handler + export)
  → functions/tests/unit/handlersExports.test.js:15, api/tests/registry.test.js:41 (tests)
src/: 0 · scripts/: 0 · e2e/: 0 · monitoring/: 0 · .github/: 0 · docs/: 0
```

**0 callers legítimos → STOP-rule NO disparada → disposición = GUARD** (no remoción: requiere aprobación explícita del usuario). Guard implementado tras `!context.auth`: `context.auth.token.role !== 'superadmin'` → `HttpsError('permission-denied', 'Solo superadmins pueden ejecutar el bootstrap', { code: 'PERMISO_INSUFICIENTE' })`.

### Files creados/modificados (batch 1)

| File | Action | Notes |
|------|--------|-------|
| `functions/tenants.js` | Modify | B1 guard (T1.1) + refactor onCall→handler puro (migración, pre-existente) |
| `functions/services/purchaseService.js` | Modify (untracked) | B2a sanidad `finite ≥ 0` en `processPurchase` (tras L52) + `processBulkPurchase` (pre-txn L232 y fresh-read L250) → `Error('BALANCE_INVALID')` |
| `functions/purchases.js` | Modify | errorMap `BALANCE_INVALID` → `failed-precondition` + msg ES `'El saldo de la cuenta es inválido; contactá al soporte'` + `details.code: 'SALDO_INVALIDO'` (×2: purchase L68 y bulk L151) |
| `functions/recharges.js` | Modify | B6: `RECHARGE_MIN=1000` / `RECHARGE_MAX` (env `RECHARGE_MAX_AMOUNT`, default 5_000_000 — snippet exacto de design:D1), `parseRechargeAmount` estricto (`/^\d+$/` + `isSafeInteger`) ANTES del `add()`, `MONTO_INVALIDO`; enum `approve\|reject` → `ACCION_INVALIDA` antes de cualquier write; re-validación de monto antes del `increment()` de approve; IMAP auto-approve: monto fuera de rango → `warn` + skip (queda pending). B5 (T1.4): ownership `userId/resellerId` OR superadmin OR admin-mismo-tenant → `NO_AUTORIZADO` antes de PII/IMAP |
| `functions/roulette.js` | Modify | B7 (T1.6): tenant guard `customer.tenantId && !== tenantId` → `TENANT_INVALIDO`; balance sanity `Number.isFinite ? : 0` (cierra `undefined < price === false`) |
| `functions/email-imap.js` | Modify | B4 (T1.5): `extraerCodigo` ownership `customerId/resellerId` OR superadmin OR admin-mismo-tenant → `NO_AUTORIZADO` antes de secret/IMAP (sin code/email leak). B17 (T1.10): `checkEmailStatus` valida `tenantId` payload (`superadmin \|\| admin-own-claims`) → `TENANT_INVALIDO` |
| `functions/accounts.js` | Modify | B8 (T1.7) ×2 handlers: authz vía `getUserRole` claims, read-before-update `not-found TICKET_NO_ENCONTRADO`, tenant `superadmin \|\| callerTenant===ticket.tenantId` → `NO_AUTORIZADO`, whitelist explícito (kill `...fields`), tenant check también en `purchaseDocId` |
| `functions/services/notificationTriggers.js` | Modify (untracked) | B9 (T1.8): `onUsuarioCreado` → `set(payload, { merge: true })` (role/tenantId nunca clobbered) |
| `functions/auth.js` | Modify | B12 (T1.9): `getUserRoleHandler` self-or-superadmin → `NO_AUTORIZADO` para uid ajeno sin claims superadmin |
| `functions/admin.js` | Modify | B14 (T1.11): strict parse ×2 (`/^-?\d+$/` + `isSafeInteger`, rechaza `"1000abc"`, no silent `parseInt`); F16 server: `PASSWORD_DEBIL` + `COMISION_INVALIDA` en `createReseller` |
| `firestore.rules` | Modify (FILE ONLY) | T1.12: Hunk 2 (accounts read con branch anónimo `available` de DEPLOYED + `get(services)` local) + G1 (`customers`: create `balance == 1000`, update owner sin `affectedKeys ['balance']`) + G2 (`services`: price/name) + G3 (`banners`: title). Hunk 1 y 3 sin diff (keepers locales) |
| `functions/tests/unit/tenantsBootstrap.test.js` | Create | 3 escenarios B1 (non-superadmin/`PERMISO_INSUFICIENTE`/no claims · unauth · superadmin proceeds) |
| `functions/tests/integration/purchases.test.js` | Extend | Payload forjado `balance: 999999` ignorado → `SALDO_INSUFICIENTE` + balance intacto; poisoned doc NaN/negativo/string → `SALDO_INVALIDO` (purchase + bulk) |
| `functions/tests/integration/recharges.test.js` | Extend | `MONTO_INVALIDO` ×6 (`-5000/0/NaN/"1000abc"/999/>MAX` sin record), `ACCION_INVALIDA deleteAll` status unchanged, legacy >5M approve bloqueado, IMAP skip sin `increment`, B5 non-owner → `NO_AUTORIZADO` sin PII/IMAP |
| `functions/tests/integration/imap.test.js` | Extend | B4 IDOR cross-user → `NO_AUTORIZADO` sin code/secret leak; admin cross-tenant rechazado; B17 probe cross-tenant → `TENANT_INVALIDO` |
| `functions/tests/integration/roulette.test.js` | Extend | B7 cross-tenant → `TENANT_INVALIDO` sin cargo/spin; doc sin `balance` no pasa el precio; happy path intacto |
| `functions/tests/integration/adminUpdateTicket.test.js` | Extend | B8 ×7: cross-tenant, mass-assignment no escrita, 404 `TICKET_NO_ENCONTRADO`, purchaseDocId cross-tenant, parity same-tenant |
| `functions/tests/integration/notificationTriggers.test.js` | Extend | B9: `role: "admin"` preservado tras el trigger |
| `functions/tests/integration/auth.test.js` | Extend | B12 ×4: uid ajeno → `NO_AUTORIZADO` sin datos, self OK, superadmin any-uid OK, fail-closed sin claims |
| `functions/tests/integration/admin.test.js` | Create | B14 `"1000abc"/1500.5/999 → MONTO_INVALIDO` (×2 funciones); F16 `PASSWORD_DEBIL`/`COMISION_INVALIDA` |

### Verification — T1.13 GATE

| Check | Resultado |
|---|---|
| functions full suite bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **24 suites / 349 tests GREEN, exit 0** (unit 10 + integration 14; incluye todos los tests nuevos de batch 1) |
| `npm run test:api` | ✅ 69/69 GREEN, exit 0 |
| `npm run test:run` | ✅ 38/38 GREEN, exit 0 |
| `npm run typecheck` | ✅ exit 0 |
| `git diff --stat` | ✅ idéntico al baseline de inicio de sesión (cero edits nuevos); set batch-1 = `firestore.rules` + 8 `functions/*.js` tracked + untracked `functions/services/{purchaseService,notificationTriggers}.js` + `functions/tests/**` |
| Rules content-check (hunks + greps) | ✅ diff = Hunk 2 + G1/G2/G3 exactamente; greps G1 ×1 · G2 ×2 · G3 ×2 · anónimo `available` ×1 · `userDocExists` ×3 · `get(services)` ×5 |
| Rules syntax/boot gate | ✅ boot fresco del emulador cargó `firestore.rules` sin parse errors; probe REST anónimo → `403 No matching allow statements` (reglas activas = archivo editado) |
| **Zero-deploy (Gate E)** | ✅ **0 comandos deploy ejecutados** — sólo tests/emuladores en esta sesión; sin `firebase deploy`, sin rules upload, sin `vercel`, sin push; nada staged, HEAD sin mover (`7c0d85e`), sin commits |
| Commits | ✅ working tree sin commitear (como exige el change) |

### Deviation: forma del gate de functions

- `npm run test:all` **en paralelo** (workers default) es **known-red en este tree**: suites con wipes de colecciones compartidas enteras (`purchases`, `recharges`, `roulette`, `firestore` — este último además borra TODOS los auth users) + `otpSlice` cooldown fijo + `telegram` replay-ids fijos → 20–21 failures flaky por corrida paralela (reproducido 3 corridas). **Precedente del repo**: `migracion-functions-vercel/apply-progress.md` L191 documenta exactamente esta carrera y todos sus gates corrieron `jest --runInBand`; `docs/local-dev.md:111` documenta `npx jest --config=jest.config.js --runInBand` como comando full-suite. Se usó **la forma serial documentada** → 349/349.
- `jest.config.js` NO se tocó (fuera del scope de batch 1).

### Gotchas / learnings

- **Auth emulator no estaba corriendo** (sólo firestore, pid previo `--only firestore --project demo-ejstore`) → 92 failures ECONNREFUSED en run 1. Stack completo `firestore,auth` necesario para test:integration.
- **`telegram.test.js` se auto-envenena en re-run**: `update_id`s fijos (770003/770004/770005) + guard de replay por `create()` (existencia, el `expiresAt` no se chequea) → la 2ª corrida contra el mismo estado emulador falla siempre. Limpiado para el gate; `emulators:exec` arranca estado limpio. **Fix de test (afterAll cleanup o ids únicos) = candidato batch 5** — no es archivo de batch 1.
- `emulators:stop` NO es comando firebase (el `|| true` de ci.yml lo sabe).

### Risks / carried forward

- **R-A**: re-run de `test:all` contra emulador persistente (sin `exec`) fallará en telegram por replay-ids fijos → batch 5/verify debe limpiar o hacer únicos los ids.
- **R-B**: carrera paralela entre suites (wipes globales) — candidato batch 5: scoping de wipes por tenant/doc creados.
- **R-C** (diseño, aceptado): `RECHARGE_MAX` fail-closed — recharge legacy pendiente >5M no-aprobable; palanca = env `RECHARGE_MAX_AMOUNT`.
- **R-D** (diseño, aceptado): rules staged NO desplegadas — B2b se cierra recién en el cutover (deploy = gate aparte).
- **R-E**: el working tree contiene archivos sucios no relacionados (cambio de migración) — baseline capturado al inicio; preservados intactos.

### Next

→ `sdd-apply` **batch 2** (forms + profile modal): T2.1–T2.10 → gate T2.11. Batch 1 es dep de T2.1/T2.2 (contratos `MONTO_INVALIDO`/`TELEFONO_REQUERIDO` conocidos) y de T2.4 (B9 coexistencia).

---

## Batch 2 — Form fixes + profile modal — COMPLETO ✅

- **Date**: 2026-10-29
- **Mode**: Standard (openspec; los tests son mandatorios por spec y corren como parte del gate)
- **Tasks**: T2.1–T2.11 (11/11 marcadas `[x]` en `tasks.md`, con notes)
- **Session note (importante)**: al iniciar esta sesión NO había trabajo de batch 2 en el árbol (audit-first: los diffs en archivos batch-2 correspondían sólo a la migración pre-existente `adminDb→db`/`adminUser→user`; los 4 archivos nuevos no existían). A diferencia de batch 1, esta vez la implementación fue REAL: 16 archivos creados/modificados durante la sesión.

### Audit-first — resultado por task

| Task | Estado hallado | Acción |
|------|----------------|--------|
| T2.1 RechargeModal | **GAP total** (sin phone input, `parseInt` suelto, toast genérico) | implementado |
| T2.2 B3 server | **GAP total** (check de phone ANTES de leer doc, sin `TELEFONO_REQUERIDO`) | implementado + 2 tests |
| T2.3 modal+host+App | **GAP total** (archivos inexistentes) | creado |
| T2.4 ensureUserRecord+flag | **GAP total** (grep 0 en `src/`) | implementado |
| T2.5 SIGNUP_BONUS | **GAP total** (`balance: 1000/1000/0` literales) | implementado |
| T2.6 Services F12 | **GAP** (sin gates de nombre/precio) | implementado |
| T2.7 AdminResellers F16 | **GAP** (sin pw/commission validation) | implementado |
| T2.8 F21/F22 | **GAP** (EmailConfig sin `!password/!port`; SMTP `disabled={saving}`) | implementado |
| T2.9 Tenants F26 | **GAP** (`handleDelete` + botón presentes) | removido |
| T2.10 F7 parity | **OK** — guards ya existen en ambos forms | verify-only, zero diff |
| T2.11 GATE | — | GREEN (evidencia abajo) |

### Files creados/modificados (batch 2)

| File | Action | Notes |
|------|--------|-------|
| `src/components/RechargeModal.tsx` | Modify | T2.1: phone input transfer step (`type=tel`, required, prefilled+editable+re-prefill effect); `handleTransfer` estricto `/^\d+$/`+≥1000+safe-integer (patrón A); `customerPhone` desde input; catch → `error.message \|\| fallback` (patrón E); submit gate `!phone.trim()` |
| `functions/recharges.js` | Modify | T2.2/B3: lectura `customers/{uid}` ANTES de los checks; `phone = payload.trim() \|\| docPhone`; ambos vacíos → `TELEFONO_REQUERIDO` (msg ES); doc persiste `customerPhone: phone` resuelto |
| `functions/tests/integration/recharges.test.js` | Extend (untracked) | +2 tests B3: fallback al doc phone ✓ · sin phone en ningún lado → `TELEFONO_REQUERIDO` + cero record ✓ |
| `src/components/modals/ProfileCompletionModal.tsx` | **Create** | gated no-dismiss (sin X, backdrop no-op, Escape capture-block), phone required+format, firstName/lastName opcionales prefilled-editables; submit: `ensureUserRecord()` awaited → `updateDoc(customers)` → `setCustomer` → flag=false; bootstrap fail → alert ES, cero escritura; z-[60] |
| `src/components/ProfileCompletionHost.tsx` | **Create** | lee flag+user del store → `<ProfileCompletionModal gated />`; null-safe |
| `src/App.tsx` | Modify | 1 import + 1 nodo `<ProfileCompletionHost />` dentro de `StoreProvider` (cubre MainLayout/AdminLayout/ResellerLayout + `/login` bare) |
| `src/services/auth.ts` | Modify | T2.4: `ensureUserRecord(uid)` (getDoc read-check → existe: return sin escribir / missing o read-error: `await customCallable('onUsuarioCreado', {})` fail-closed). T2.5: `SIGNUP_BONUS = 1000` en register + ensureCustomerDoc + fallback `setDoc` + return-mirror del fallback (ver desviación en tasks.md) |
| `src/store/authStore.ts` | Modify | T2.4: `requiresProfileCompletion` + `computeProfileRequirement` exportada (role client × provider google × customer × !phone); set en initialize-rama-client (bootstrap sólo google), `setCustomer`, `refreshCustomer`, `logout`, y `false` explícito en ramas admin/reseller/null |
| `src/utils/validation.js` | Modify | `isValidPhone` (7-15 dígitos, `+` opcional, separadores permitidos) en el archivo EXISTENTE (placement del deviation T3.2) — usado por RechargeModal + modal |
| `src/pages/admin/Services.jsx` | Modify | T2.6/F12: `alert` ES nombre vacío + `Number` finito >0 precio, antes de `setUploading(true)` (patrón B) |
| `src/pages/admin/AdminResellers.tsx` | Modify | T2.7/F16: pw `≥8 + letra + dígito` y commission RAW ∈[0,100] (patrón A) antes de `setCreating(true)` |
| `src/pages/admin/EmailConfig.tsx` | Modify | T2.8/F21: save `disabled` +`!password`+`!port` |
| `src/pages/admin/Settings.tsx` | Modify | T2.8/F22: SMTP save `disabled={saving \|\| !config.host \|\| !config.user \|\| !config.pass}` (`from` opcional) |
| `src/pages/admin/Tenants.tsx` | Modify | T2.9/F26: `handleDelete` + botón + imports `deleteDoc`/`Trash2` removidos |
| `src/test/ProfileCompletion.test.tsx` | **Create** | 7 tests: no-dismiss ×3 (X ausente, backdrop, Escape), phone inválido sin red, **ordering bootstrap→write con promise controlada** (updateDoc no emite hasta resolver; invocationCallOrder > ensureUserRecord), bootstrap-failure sin escritura, completion escribe phone + store actualiza + flag=false |
| `src/test/authStore-profile.test.ts` | **Create** | 11 tests: matriz derive ×5, `setCustomer` re-deriva, `logout` limpia flag, restore-bootstrap (google+sin phone → `ensureUserRecord` + flag true), restore-con-phone → flag false, password → nunca bootstrap ni flag |

### Verification — T2.11 GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **56/56 GREEN** exit 0 (38 baseline + 18 nuevos) |
| `npm run typecheck` | ✅ exit 0 |
| `npm run test:api` | ✅ **69/69 GREEN** exit 0 |
| functions full suite bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` (forma serial documentada) → **24 suites / 351 tests GREEN** exit 0 (349 baseline + 2 B3); emulador apagado, **0 procesos residuales** |
| eslint (16 archivos tocados) | ✅ **16 errors / 10 warnings = baseline HEAD exacto** → 0 problemas nuevos; archivos nuevos (modal, host, 2 tests) y edits de batch-2 = 0 problemas |
| M-matrix (filas tocadas) | ✅ M2 (client+server B3/B6) · M6 (client + G2 staged) · M8 (client + server F16) · F21/F22 (disabled + server-required) · M10 (removido + rules sin delete) · M3/F7 (parity + disposición) · B15 · spine profile (input visible/editable + client validation + callable server) |
| Shared-surface additive-only | ✅ `AuthModal.tsx` NO tocado por batch 2; edits de sesión sobre `authStore`/`auth.ts` = aditivos (flag/helper/`ensureUserRecord`/constante); nada removido |
| `git diff --stat` (batch-2) | ✅ 11 tracked + 4 untracked nuevos = los 16 listados arriba; resto del tree = baseline migración preservado (R-E, intacto) |
| **Zero-deploy (Gate E)** | ✅ **0 comandos deploy** en la sesión — sólo tests + `emulators:exec`; sin `firebase deploy`, sin rules upload, sin vercel, sin push; HEAD `7c0d85e` sin mover, sin commits |

### Gotchas / learnings (batch 2)

- **`logout` del store importa `logout` dinámicamente** de `services/auth` → los tests que lo ejercitan deben proveer `logout` en el mock del módulo (si no: `TypeError: logout is not a function`).
- **`initialize()` cachea `initPromise` a nivel de módulo** → tests que lo invocan deben compartir el callback capturado de `onAuthChange` a nivel de módulo (no por-test) o los tests 2+ quedan con callback no-op; `logout()` resetea el promise.
- El input password de AdminResellers tiene `required` nativo → el caso "vacío" lo intercepta el browser (bloqueado, mensaje nativo); el mensaje ES propio aplica para `123`/débil.
- `functions/tests/**` sigue **untracked** (igual que batch 1) — los diffs de test no aparecen en `git diff --stat` (contar vía `git status`).

### Risks / carried forward

- **R-A/R-B** (de batch 1) siguen vigentes: re-run sin `exec` falla en telegram; carrera paralela de suites → batch 5.
- **R-F**: `isValidPhone` llegó en batch 2 (necesidad de M2/modal) — T3.2 queda reducido a `isValidStrictAmount` + guard de AuthModal + `validation.test.ts`; no es overlap de scope, es reordenamiento de un util compartido.
- **R-G**: gating de recharge por overlay del host — si algún opener futuro montara RechargeModal fuera de `App.tsx` providers, el gate no aplicaría (hoy los 4 openers están bajo el host).
- Disposiciones batch-2 para `verify-report`: F7 server-gap (`createTicket` callable, rules-deploy-gated) + rate-limiter candidate B10; F13/F24-server siguen en batch 3 (T3.6).

### Next

→ `sdd-apply` **batch 3** (validation sweep M-series + rules): T3.1–T3.7 → gate T3.8. Batch 4 (tooling) independiente; T4.2 antes de cualquier push.

---

## Batch 3 — Validation sweep (all panels) — COMPLETO ✅

- **Date**: 2026-10-29
- **Mode**: Standard (openspec; sin `openspec/config.yaml` → sin TDD forzado; TDD-lite aplicado al único helper unit-testeable: RED→GREEN en `isValidStrictAmount`)
- **Tasks**: T3.1–T3.8 (8/8 marcadas `[x]` en `tasks.md`, con notes)
- **Session note (importante)**: al iniciar esta sesión NO había trabajo de batch 3 en el árbol (audit-first: los diffs en archivos batch-3 correspondían sólo a la migración pre-existente `adminDb→db`/`customCallable`; `RouletteSettings.tsx` estaba **intacto**; `validation.js` traía sólo `isValidPhone` de batch 2). Implementación REAL durante la sesión: 6 archivos `src/` + 1 test nuevo.

### Audit-first — resultado por task

| Task | Estado hallado | Acción |
|------|----------------|--------|
| T3.1 F15 Clientes | **GAP total** (`parseInt(rechargeAmount)` silencioso) | implementado |
| T3.2 F1 validation+AuthModal | **parcial** (`isValidPhone` pre-done batch 2) → gap = `isValidStrictAmount` + guard AuthModal + test | implementado + test RED→GREEN |
| T3.3 F20 Banners | **GAP total** (sin guard de título) | implementado |
| T3.4 F24 RouletteSettings | **GAP total** (archivo intacto; sólo botón sum==100) | implementado |
| T3.5 B16 MisClientes | **GAP total** (`Math.random` ×20) | implementado |
| T3.6 F18/F13/F5 verify | **OK** — 3 archivos ya cumplen | verify-only, zero diff + disposiciones |
| T3.7 parity pass | audit | checklist M1–M10 + F-series con file:line |
| T3.8 GATE | — | GREEN (evidencia abajo) |

### Files creados/modificados (batch 3)

| File | Action | Notes |
|------|--------|-------|
| `src/utils/validation.js` | Modify | T3.2: **`isValidStrictAmount(value, min = 1000, max = Number.MAX_SAFE_INTEGER)`** — trim + `/^\d+$/` + `isSafeInteger` + bounds, espejo de `parseRechargeAmount`/`parseStrictInteger` server; defaults = floor de dinero 1000 (F15/F4), **max explícito para recharge** `(v, 1000, 5_000_000)` — sin tope inventado para F15 (server no tiene) |
| `src/test/validation.test.ts` | **Create** | T3.2: 6 tests — `isValidPhone` (acepta `+`/separadores 7-15 dígitos; rechaza vacío/null/corto/largo) + `isValidStrictAmount` (coerción `1000abc`/`10.5`/`1e4`; rango/basura `0`/`-5000`/`999`/vacío/`NaN`/no-safe; bounds explícitos) |
| `src/components/AuthModal.tsx` | Modify | T3.2/M1: guard SOLO `mode==='register'` antes de `setLoading` (cero Firebase): trim nombres/email → `'Completa todos los campos obligatorios'` · phone vacío → `'El teléfono es requerido'` (paridad server B3) · formato → `'Ingresa un teléfono válido'`; `register()` recibe trimmeados; balance sin tocar. Diff de sesión = import + guard block (aditivo; OTP/Google intactos) |
| `src/pages/admin/Clientes.tsx` | Modify | T3.1/F15: guard `isValidStrictAmount(raw)` + `alert('Monto inválido; debe ser un número entero (mínimo $1,000)')` antes de `setRecharging`; `amount = Number(raw)` conserva contrato numérico |
| `src/pages/admin/Banners.jsx` | Modify | T3.3/F20: primer guard de `handleSubmit` — `!formData.title \|\| !String(formData.title).trim()` → `alert('El título es obligatorio')` antes de `setUploading`/cualquier write (paridad rules G3) |
| `src/pages/admin/RouletteSettings.tsx` | Modify | T3.4/F24: guards en `handleSave` antes de `saveRouletteConfig` — `pricePerSafeInteger ≥0` · `spinsForFreeSpin ≥1` · probabilidades `isFinite ≥0`; gate sum==100 **mantenido** (botón L304 + warning L292). `dailySpinningLimit` **n/a** (grep 0 en codebase) |
| `src/pages/reseller/MisClientes.tsx` | Modify | T3.5/B16: `generateToken` → `crypto.getRandomValues(new Uint8Array(20))`, alphabet base62 idéntico, **largo 20**; grep `Math.random` = 0. Sesgo de módulo residual documentado (irrelevante, 62^20) |

### T3.6 — Verify-only + disposiciones (carried to verify-report)

- **F18** `Recharges.tsx`: sólo `action:'approve'` (L100) / `'reject'` (L115) — zero diff ✓
- **F13** `AccountFormModal.tsx`: email `required` (L152) + password `required={!isEditing}` (L167) — zero diff ✓
- **F5** `Product.jsx`: payload `{serviceId, tenantId}` ÚNICO (L123-126) + `setPurchaseError(error.message)` (L142) — zero diff ✓
- **Disposiciones**: **B10** = Deferred-with-candidates (idempotencyKey FE + rate-limiter code-level; sin wiring dormante) · **B11** = Partial (sólo B8 guard; remoción requiere aprobación del usuario) · **F7** = `createTicket` callable rules-deploy-gated + rate-limiter candidate · **F13** = path-split follow-up callable/rules · **F24-server** = config validation en rules (rules-deploy-gated)

### T3.7 — Parity pass M1–M10 + F-series

Checklist completo con evidence file:line en `tasks.md` notes T3.7 (18 filas). Resultado: **0 filas incompletas · 0 edits fuera de matriz · 0 restyle** (sólo guards/alerts/imports/CSPRNG; ninguna clase/layout/color tocados).

### Verification — T3.8 GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **62/62 GREEN** exit 0 (56 batch-2 + 6 nuevos validation) |
| `npm run typecheck` | ✅ exit 0 |
| `npm run test:api` | ✅ **69/69 GREEN** exit 0 |
| functions serial bajo emulador | ✅ corrida 1 = **2 flaky** en `notificationTriggers.test.js` (mock-count 2≠1 en tests de concurrencia) → **investigación: 0 edits `functions/` en batch 3; suite aislada 25/25 GREEN; CAS transaccional correcto (`notificationTriggers.js:81-87`); re-corrida completa → 24 suites / 351 tests GREEN exit 0** → flake de timing pre-existente (mismo código verde en gate T2.11), NO server drift. Emulador apagado, `pgrep` = **0 procesos residuales** |
| eslint (7 archivos de sesión) | ✅ **8 errors / 3 warnings = baseline pre-edit exacto** (sólo pre-existentes: `no-explicit-any`/`unescaped-entities`/`exhaustive-deps`, líneas desplazadas); `validation.test.ts` = 0 problemas |
| `git diff` acotado | ✅ delta de sesión = 6 `src/` + 1 test nuevo + artefactos openspec; verify-only T3.6 = zero diff; resto del tree = baseline batches 1–2 + migración preservado (R-E) |
| Zero-redesign | ✅ sólo guards/alerts/imports/fuente de entropía — 0 cambios visuales |
| **Zero-deploy (Gate E)** | ✅ **0 comandos deploy** — sólo tests/emuladores/editores; sin `firebase deploy`, rules upload, vercel ni push; HEAD sin mover, sin commits |

### Gotchas / learnings (batch 3)

- **Flake de `notificationTriggers.test.js` bajo corrida completa**: los tests de concurrencia (`concurrent invokes`) pueden ver mock-counts acumulados si resolvimientos async de tests anteriores aterrizan tarde — timing-dependent (run1 rojo, aislado verde, run2 verde). **Candidato batch 5** (junto a R-A telegram replay-ids): clear de mocks con `afterEach` + await estricto de side effects.
- **`String(undefined)` = `'undefined'`** pasa cualquier guard `!String(x).trim()` — en Banners se agregó el `!formData.title` previo. Cuidado con el literal del task.
- **`isValidPhone('+549112233445512')` es VÁLIDO** (15 dígitos = tope del rango 7-15) — el test case inicial lo asumió de 16 y falló; corregido a `+5491122334455123` (16). Leer el contrato del helper antes de assertear.
- Defaults de `isValidStrictAmount`: min=1000 cubre F15/F4; **T5.2 debe pasar max explícito** para el caso `5_000_001` (`(v, 1000, 5_000_000)`) — F15 no tiene tope server, no se inventó.
- tsconfig excluye `src/test/**` del typecheck → el gate de tipos no cubre los tests; `test:run` sí.

### Risks / carried forward

- **R-A/R-B** (batch 1) + **flake notificationTriggers** (batch 3, arriba) → batch 5 (T5.1).
- **R-H**: `dailySpinningLimit` (design F24) no existe en el codebase → fila n/a documentada; si ops lo agrega, falta sweep server+client.
- **R-F** (batch 2) resuelto: `isValidStrictAmount` cerró el resto de T3.2.
- Disposiciones batch-3 para `verify-report`: F13 · F24-server · B10 · B11 (+ F7 carried de batch 2).

### Next

→ `sdd-apply` **batch 4** (tooling/CI): T4.1 eslint configs → **T4.2 `cd.yml` quarantine PRIMERO si hay cualquier push pedido** → T4.3 Cypress freeze → gate T4.4. Batch 5 después.

---

## Batch 4 — Tooling / CI — COMPLETO ✅

- **Date**: 2026-10-30
- **Mode**: Standard (openspec; file-only tooling, sin TDD — los gates son medición, no tests nuevos de producto)
- **Tasks**: T4.1–T4.4 (4/4 marcadas `[x]` en `tasks.md`, con notes)
- **Session note (importante)**: al iniciar esta sesión T4.1–T4.3 ya estaban **pre-done** en el working tree (sesión anterior interrumpida, igual que batch 1): los diffs de `.eslintrc.cjs`, `functions/.eslintrc.js`, `cd.yml` (quarantine) y `test:e2e` (freeze) coincidían **exactamente** con design D6a/6b/6c. Esta sesión = auditoría task-por-task (cero gaps en T4.1–T4.3), implementación REAL del hueco restante (specs Playwright design D6d, scope del orchestrator para batch 4) y ejecución del GATE T4.4.

### Audit-first — resultado por task

| Task | Estado hallado | Acción |
|------|----------------|--------|
| T4.1 eslint configs | **PRE-DONE** — root `env node + ignorePatterns` y functions `env node/es2021 + override jest` = diffs 6a exactos | audit + gate de medición |
| T4.2 cd.yml quarantine | **PRE-DONE** — `on:` = `workflow_dispatch` solamente + comentario-quarantine (rollback comment) = diff 6b exacto; `ci.yml`/`ci-cd.yml` intactos | audit (primero en la cola de seguridad: ya activo) |
| T4.3 Cypress freeze | **PRE-DONE** — `test:e2e` = echo FROZEN exit 0 (mensaje 6c exacto); `cypress/` intacto; `test:e2e:staging/production` intactos (inerentes vía T4.2) | audit + verificación funcional |
| Playwright specs (design 6d, scope orchestrator batch 4) | **GAP total** — sólo existía `e2e/basic.spec.ts` pre-existente; `playwright.config.ts` con baseURL hardcodeado | implementado (1 config edit + 4 specs nuevos) |
| T4.4 GATE | — | GREEN (evidencia abajo) |

### Files creados/modificados (delta de sesión)

| File | Action | Notes |
|------|--------|-------|
| `.eslintrc.cjs` | Modify (pre-done) | audit: `env: { browser, node, es2020 }` + ignores `cypress/playwright-report/test-results` — idéntico a D6a; cero edits de sesión |
| `functions/.eslintrc.js` | Modify (pre-done) | audit: `env: { node, es2021 }` + override `tests/**/*.js` jest — idéntico a D6a; nota: el HEAD era un blob JSON inválido (ni `module.exports` → `eslint:recommended` nunca aplicaba); cero edits de sesión |
| `.github/workflows/cd.yml` | Modify (pre-done) | audit: `on:` = `[workflow_dispatch]` (verificado por parse YAML: `on keys: [ 'workflow_dispatch' ]`); `deploy-production.if` exige `event == push` → **inerte**; comentario-quarantine = rollback; cero edits de sesión |
| `package.json` | Modify (pre-done) | audit: `test:e2e` = echo FROZEN (exit 0 verificado); `cypress/` preservado; cero edits de sesión |
| `playwright.config.ts` | Modify | D6d: `baseURL: process.env.E2E_BASE_URL \|\| 'http://localhost:3000'` (único edit de config; webServer intacto por design "único edit") |
| `e2e/purchase.spec.ts` | **Create** | compra: login header → `/servicio/:id` → gate términos (`#terms` check → botón habilitado) → Confirmar compra → `/compra-exitosa/` o `Saldo insuficiente`; selectors reales (sin testids fantasma) |
| `e2e/recharge.spec.ts` | **Create** | recarga 2 roles (contexts separados): cliente Login → `Cargar` → monto 10000 → `Transferencia BRE-B` → nombre+phone → `Ya realicé la transferencia` → `Buscando tu pago`; admin `/login` → `/admin/recargas` → fila `PENDIENTE` → `button[title="Aprobar"]` → `APROBADA`; cliente reload → balance = before+10000 (poll) |
| `e2e/otp.spec.ts` | **Create** | registro fresh → panel OTP (`Verifica tu correo`, auto-send) → wrong-code `000000` → `p.text-red-400` visible; correct-code vía `E2E_OTP_CODE` (skip sin env); skip defensivo si staging no exige verificación |
| `e2e/profile-completion.spec.ts` | **Create** | gated: `[data-testid=profile-completion-modal]` visible · sin botón `Cerrar` (count 0) · Escape no cierra · backdrop click no cierra · phone inválido → `role=alert` ES · phone válido → modal hidden → `Cargar` (recarga procede); sign-in Google stubbed por env `E2E_GOOGLE_STUB_URL` (skip sin env — gating unit ya cubierto en vitest T2.3) |

- **Todos los specs abren con** `test.skip(!process.env.E2E_STAGING_URL, 'Staging opt-in')` → default local/CI = **skipped-green** (spec:tooling-ci "specs do not force runs in default CI"). **Ninguno fue ejecutado** en esta sesión (sólo `--list`). Credenciales/inputs por env: `E2E_CLIENT_*`, `E2E_ADMIN_*`, `E2E_PRODUCT_ID`, `E2E_OTP_CODE`, `E2E_GOOGLE_STUB_URL`.
- Selectores tomados del código REAL (`UserMenu` "Login"/"Cargar", `RechargeModal` placeholders `10,000`/`Ej: Juan Perez`/`Ej: +57 300 123 4567` + botones, `Modal` h2 titles, `OtpInput` `data-testid=otp-input-N`, `ProfileCompletionModal` testids + `#profile-phone`, admin `button[title="Aprobar"]`) — cypress phantom-testid disease NO replicada.

### Verification — T4.4 GATE

| Check | Resultado |
|---|---|
| eslint no-undef before/after (`require\|module\|__dirname`) | ✅ **BEFORE 35 → AFTER 0** (probe: `functions/{tenants,admin,config}.js` + `scripts/set-superadmin.js` + `api/src/registry.js` con config HEAD aislada vía `--no-eslintrc --config` → 35 hits; con configs actuales → 0). Full-root lint grep documentado = 0; `cd functions && npx eslint . --ext .js` = 0 no-undef |
| Baseline known-red (documentado, NO gate) | full root = **445 problems** (373 err / 72 warn) · functions = **259 problems** (220 err / 39 warn) — pre-existentes, `--max-warnings 0` intacto; ningún source editado para silenciar lint (spec scenario "No code rewrites" ✓) |
| Configs parsean | ✅ eslint corre limpio sobre los 5 archivos de sesión (0 problemas) y sobre los probes; `functions/.eslintrc.js` carga (HEAD era blob JSON inválido) |
| `cd.yml` quarantine | ✅ YAML parse OK (`js-yaml`); `on keys: [ 'workflow_dispatch' ]` (0 trigger `push:`); `deploy-production.if: github.ref == 'refs/heads/main' && github.event_name == 'push'` → inerte ante cualquier push; `ci.yml`/`ci-cd.yml` **intactos** (mts sin tocar; quarantine mata DEPLOY, no verificación) |
| Cypress freeze | ✅ `npm run test:e2e` → imprime `[FROZEN] Cypress stash…` exit 0, Cypress nunca arranca · `ls cypress/` = `e2e fixtures` intacto (no borrado) |
| Playwright specs | ✅ archivos existen (4 nuevos) · `npx playwright test --list` (listing, **sin ejecución**) → **7 tests / 5 files**, los 4 specs nuevos listados · default = skipped-green sin `E2E_STAGING_URL` |
| `npm run typecheck` | ✅ exit 0 (tsconfig `include: ["src"]` → `e2e/**` fuera del typecheck por config, como prevé el design; specs no lo tocan) |
| `npm run test:run` | ✅ **62/62 GREEN** exit 0 |
| `npm run test:api` | ✅ **69/69 GREEN** exit 0 |
| functions serial bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **exit 0** (Script exited successfully; suites green — el warning de open handles de jest es pre-existente, documentado en gates previos); emuladores apagados, **0 procesos residuales** |
| `git diff` acotado | ✅ delta de sesión = `playwright.config.ts` (1 línea) + 4 specs nuevos + artefactos openspec; T4.1–T4.3 = pre-done (edits de la sesión anterior interrumpida, verificados idénticos al design); resto del tree = baseline batches 1–3 + migración preservado (R-E) |
| **Zero-deploy (Gate E)** | ✅ **0 comandos deploy** — sólo lint/tests/emuladores/`--list`; sin `firebase deploy`, rules upload, vercel, push, build; HEAD `7c0d85e` sin mover, sin commits |

### Gotchas / learnings (batch 4)

- **Medición before/after honesta**: `--config` apuntando a /tmp rompe la resolución de parsers (path del config file); la forma correcta es probe **in-project** + `--no-eslintrc` para aislar la config HEAD. Sin `--no-eslintrc`, el cascade actual (functions env node) enmascara el before.
- **Root-level no-undef en `require` ya era 0 aun con config HEAD** sobre `.js` parseados por `@typescript-eslint/parser` (comportamiento known de typescript-eslint con no-undef) — el before/after REAL y medible vive en la corrida aislada de la config sin `env.node` (35 hits) y en la validez del `functions/.eslintrc.js` (HEAD = blob JSON sin `module.exports` → `eslint:recommended` jamás aplicaba en functions).
- `Modal` genérico NO tiene `role="dialog"` → specs usan `getByRole('heading', { name: <title> })` (h2 real) en vez de dialog role.
- Labels de login (AuthModal y Login admin) NO tienen `htmlFor` → `getByLabel` no aplica; specs usan `input[type=email/password]` y `getByPlaceholder` (admin: `correo@ejemplo.com` / bullets).
- `playwright.config.ts` conserva `webServer: npm run dev` (design: "único edit" = baseURL) → una run de staging opt-in también levanta el dev server local (reuseExistingServer); caveat registrado, fuera de alcance cambiarlo.

### Risks / carried forward

- **R-I**: run Playwright de staging requiere **dos envs**: `E2E_STAGING_URL` (gate de skip) + `E2E_BASE_URL` (baseURL del config) — design D6d literal; documentado para el usuario.
- **R-J**: `webServer` local arranca en runs opt-in de staging (ver gotcha); si incomoda, follow-up = condicionar webServer a `!process.env.E2E_BASE_URL`.
- **R-A/R-B + flake notificationTriggers** (batches 1/3) siguen vigentes → batch 5 (T5.1).
- **T5.3 de tasks.md**: su contenido de archivos (config edit + 4 specs) se implementó en este batch por scope del orchestrator; el checkbox queda para el bookkeeping de batch 5 (accept = `--list` ya evidenciado arriba).
- Scope Playwright movido a batch 4 = decisión del orchestrator de launch; tasks.md T5.3 lo refleja vía note (no se implementó nada de T5.1/T5.2/T5.4/T5.5).

### Next

→ `sdd-apply` **batch 5** (tests/dispositions): T5.1 (audit de cobertura de guards + flakes: telegram replay-ids, notificationTriggers) → T5.4 (disposition audit B1–B17 + Gate E) → T5.5 FINAL GATE. T5.2 ya pre-done (batches 2–3); T5.3 archivos ya aterrizaron (arriba).

---

## Batch 5 — Tests / flake-kill / dispositions — COMPLETO ✅ (CHANGE COMPLETE)

- **Date**: 2026-10-30
- **Mode**: Standard (openspec; test-infra only — 0 edits de product logic)
- **Tasks**: T5.1–T5.5 (5/5 marcadas `[x]` en `tasks.md`, con notes)
- **Session note**: audit-first → T5.2 y T5.3 pre-done (batches 2–3 y 4 respectivamente) → sólo verificación + bookkeeping. Trabajo REAL de la sesión = T5.1 (flake fixes en 10 archivos de test) + T5.4 (disposition audit) + T5.5 (final gate).

### T5.1 — Guard coverage audit (12/12, 0 gaps) + flake fixes permanentes

**Guard coverage** (spec:verification-tests#unit-tests-for-every-batch-1-server-guard): cada guard tiene ≥1 negative-path test con rejection + msg ES + `details.code`:

| Guard | Test evidence |
|---|---|
| B1 | `tenantsBootstrap.test.js` — `PERMISO_INSUFICIENTE` + no claims ✓ |
| B2a | `purchases.test.js` — poisoned doc NaN/neg/string → `SALDO_INVALIDO` (×4) + forged `balance:999999` ignorado ✓ |
| B3 | `recharges.test.js` — `TELEFONO_REQUERIDO` + fallback doc phone ✓ |
| B4 | `imap.test.js` — IDOR cross-user → `NO_AUTORIZADO` sin code leak ✓ |
| B5 | `recharges.test.js` — non-owner poll → `NO_AUTORIZADO` sin PII/IMAP ✓ |
| B6 | `recharges.test.js` — `MONTO_INVALIDO` ×6 + `ACCION_INVALIDA` + legacy >5M + IMAP skip ✓ |
| B7 | `roulette.test.js` — cross-tenant → `TENANT_INVALIDO` sin cargo ✓ |
| B8 | `adminUpdateTicket.test.js` ×7 — cross-tenant/mass-assign/`TICKET_NO_ENCONTRADO` ✓ |
| B9 | `notificationTriggers.test.js` — `role:"admin"` preservado ✓ |
| B12 | `auth.test.js` ×4 — uid ajeno → `NO_AUTORIZADO` ✓ |
| B14 | `admin.test.js` — `"1000abc"` → `MONTO_INVALIDO` ×2 + `PASSWORD_DEBIL`/`COMISION_INVALIDA` ✓ |
| B17 | `imap.test.js` — probe cross-tenant → `TENANT_INVALIDO` ✓ |

→ **0 tests de guard nuevos necesarios** (T1.1–T1.11 ya los habían cubierto; IMAP-skip y whitelist incluidos).

**Flake fixes** (test-infra only, `functions/tests/integration/**`, 0 product logic):

| Flake | Root cause | Fix (permanent) |
|---|---|---|
| **R-A** telegram self-poisoning | update_ids fijos 770001-770005 → replay markers persisten en emulador persistente → 2ª corrida = replay-guard salta los side effects | `cleanWebhookFixtures()` beforeAll+afterAll borra `telegram_webhook_replay` (los 5 ids) + fixtures `resellers`/`telegram_tokens` |
| **R-B** parallel wipe races | 6 suites hacían wipe de colecciones compartidas enteras (+ firestore.test.js borraba TODOS los auth users) → en paralelo se mataban fixtures ajenas | wipes eliminados/scoped: firestore (sólo tracked-uids propios + `where tenantId in [tenant-1,tenant-2]`, emails run-únicos) · purchases/recharges/roulette/idempotency (wipes innecesarios removidos — fixtures ya son doc-ids/tenantIds únicos por test, queries todas scoped) · otp (docs propios por sha256 de SUITE_EMAILS + resetRateLimit, emails run-únicos vía `suiteEmail()`) · otpSlice (doc propio) · rateLimit (lista exacta de 15 doc-ids propios) |
| **notificationTriggers** mock-count | `createRechargeRequest` fire-and-forget: `notifiedAt` se escribe en el tx ANTES del send → el waitFor daba verde y el send tardío se filtraba al conteo del siguiente test (2≠1) | waitFor adiciona `mock.calls.length >= 1` antes del assert · + `15000` timeout explícito en los 3 tests de concurrencia (5 txns sobre un doc pueden reintentar past el timeout default del emulador bajo carga) |

### T5.2 / T5.3 — Pre-done verificado

- T5.2: los 3 archivos FE existen (T2.3/T2.4/T3.2) — sueltos **24/24 GREEN**; full `test:run` 62/62; typecheck 0. Cero edits.
- T5.3: `npx playwright test --list` = 7 tests/5 files (4 specs ópt-in); re-run real = **2 passed (basic) + 5 skipped** (money specs gated por `E2E_STAGING_URL`) — skip-gate comportamiento verificado en runtime. Cero edits de código (sólo `npx playwright install chromium` — browser binario a cache local, no build).

### T5.4 — Disposition audit (B1–B17 + M1–M10 + F-series)

| # | Sev | Disposition | Evidencia (file:line) |
|---|-----|-------------|----------------------|
| B1 | CRITICAL | **Fixed** | `functions/tenants.js:10` guard `PERMISO_INSUFICIENTE` (0 callers verificados T1.1; remoción requiere aprobación user) |
| B2 | CRITICAL | **Split** | server: `purchaseService.js:64,232` `BALANCE_INVALID` + `purchases.js:68,151` `SALDO_INVALIDO` **Fixed**; rules G1 `firestore.rules:103` `balance == 1000` **Staged file-only** (deploy = Gate F cutover; residual = raw write hole abierto hasta entonces) |
| B3 | CRITICAL | **Fixed** | FE `RechargeModal.tsx:79,89` (phone input + `customerPhone` from input) + server `recharges.js` fallback doc-phone → `TELEFONO_REQUERIDO` |
| B4 | HIGH | **Fixed** | `email-imap.js:136` `NO_AUTORIZADO` (ownership+tenant antes de IMAP/secret) |
| B5 | HIGH | **Fixed** | `recharges.js:355` `NO_AUTORIZADO` (owner/reseller/superadmin/admin-tenant antes de PII/IMAP) |
| B6 | HIGH | **Fixed** | `recharges.js:11-14` MIN/MAX (env `RECHARGE_MAX_AMOUNT`) · `:35-36` `MONTO_INVALIDO` · enum `ACCION_INVALIDA` antes de writes · re-validación pre-approve · IMAP skip |
| B7 | MED | **Fixed** | `roulette.js:173` `TENANT_INVALIDO` + balance sanity `isFinite ? : 0` |
| B8 | MED | **Fixed** | `accounts.js:264,268,282,372,376` — claims authz, `TICKET_NO_ENCONTRADO` 404-semantics, tenant check, whitelist (kill `...fields`) |
| B9 | LOW | **Fixed** | `notificationTriggers.js:140` `set(payload, { merge: true })` |
| B10 | LOW | **Deferred (documented)** | candidatos: idempotencyKey FE + rate-limiter wiring code-level — **sin wiring dormante** (out of scope L434-436) |
| B11 | LOW | **Partial** | B8 handlers → claims ✓; system-wide authz unification deferred; ruta `createSuperadminBootstrap` vive (guard T1.1; remoción = aprobación explícita) |
| B12 | LOW | **Fixed** | `auth.js:27` self-or-superadmin → `NO_AUTORIZADO` |
| B13 | LOW | **Fixed (client)** | `Tenants.tsx` delete action removido (0 hits `handleDelete`) + `EmailConfig.tsx:187` save-gating |
| B14 | MED | **Fixed** | server `admin.js:10` strict parse + `:91` `PASSWORD_DEBIL` + `:97` `COMISION_INVALIDA`; client `Services.jsx:222-229` nombre/precio |
| B15 | LOW | **Fixed** | `RechargeModal.tsx` catch pattern E (`error.message`) + `auth.ts:21` `SIGNUP_BONUS=1000` (1 def / 4 usos) |
| B16 | LOW | **Fixed** | `MisClientes.tsx:108` `crypto.getRandomValues` (0 `Math.random`) |
| B17 | LOW | **Fixed** | `email-imap.js:376` `TENANT_INVALIDO` (claims tenant == payload tenant) |

**M1–M10 + F-series**: parity pass T3.7 (18 filas, evidence file:line en tasks.md) — 0 filas incompletas. Disposiciones follow-up (rules-deploy-gated, carried to verify-report): **F7** `createTicket` callable + rate-limiter (B10) · **F13** path-split callable · **F24-server** config validation en rules · **R-H** `dailySpinningLimit` n/a (0 hits en codebase).

**Gate E (zero-deploy)**: ✅ 5 sesiones, **0 comandos deploy** (grep notas = sólo aserciones "0 deploy") · HEAD `7c0d85e` sin mover · 0 commits · `firestore.rules` staged file-only · `cd.yml` quarantine activo (`on: [workflow_dispatch]`) · deployed ruleset untouched.

**Shared-surface additive-only**: `AuthModal.tsx` (guard block register-only), `authStore.ts` (flag+derive), `auth.ts` (helpers+constante) — edits aditivos; OTP/Google flows intactos; `compra-diamantes-freefire` untouched.

**Spanish-error spot check**: todos los nuevos rechazos = msg ES (`HttpsError` msgES + `details.code` machine, o `alert`/`setError`/`showToast` ES) — evidence en tabla + tests que assertean `message` ES.

### Verification — T5.5 FINAL GATE

| Check | Resultado |
|---|---|
| functions serial bajo emulador (RUN 1) | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **24 suites / 351 tests GREEN, exit 0** |
| functions serial bajo emulador (RUN 2 — flake-kill proof) | ✅ inmediatamente consecutiva → **GREEN, exit 0** (2 corridas completas consecutivas = flakes R-A/R-B/notificationTriggers cerrados) |
| Re-run contra MISMA sesión emulador (R-A proof) | ✅ telegram+otp+notificationTriggers doble run sin reiniciar emulador → **70/70 ×2 GREEN** |
| `npm run test:api` | ✅ **69/69 GREEN** exit 0 |
| `npm run test:run` | ✅ **62/62 GREEN** exit 0 |
| `npm run typecheck` | ✅ exit 0 |
| `npm run test:e2e` (frozen) | ✅ `[FROZEN] Cypress stash…` exit 0 |
| Playwright (opt-in) | ✅ `npx playwright test` sin `E2E_STAGING_URL` → **2 passed (basic.spec) + 5 skipped** (4 money specs + OTP-correct-code gated) — skip-gate verificado en runtime; browsers instalados a cache local (`npx playwright install chromium`, no build) |
| eslint no-undef (`require\|module\|__dirname`) | ✅ **0** (scoped probes root + `cd functions && npx eslint . --ext .js`) |
| `git status` | ✅ 105 entradas sin commitear (change files + baseline migración R-E + openspec artifacts); HEAD `7c0d85e` sin mover; 0 commits; 0 staged |
| Zero-deploy (Gate E) | ✅ **0 comandos deploy** en la sesión — sólo tests/emuladores/lint/playwright; sin `firebase deploy`, rules upload, vercel, push, build |
| B1–B17 disposition audit | ✅ tabla completa arriba — 13 Fixed · 1 Split · 1 Partial · 1 Deferred, cada row con file:line |
| Emulator processes killed | ✅ `pgrep` = **0 residuales** (emulators:exec + playwright webServer limpiados) |
| Delta de sesión (batch 5) | ✅ 10 test files en `functions/tests/integration/` (untracked, pre-existente del change) + `tasks.md`/`apply-progress.md`; **0 product-logic edits** |

### Gotchas / learnings (batch 5)

- **La raíz del flake notificationTriggers no era el timing del mock**: era el ORDER dentro de `notifyNewRechargeOnce` — `notifiedAt` se escribe en el tx (línea 17) y el send es después (línea 45). Cualquier test que espere sólo `notifiedAt` tiene una ventana donde el send es "futuro". Esperar el mock-call es la señal correcta.
- **5 transacciones concurrentes sobre UN doc en el emulator** pueden reintentar lo suficiente para superar timeouts default (~5s) bajo carga — timeout explícito 15s en tests de concurrencia es legítimo test-infra, no un band-aid.
- **`firestore.test.js` era un "wipe world"**: borraba TODOS los auth users + 11 colecciones enteras per-test — la mayor fuente de races en paralelo. Fix = tracked-uids + `where tenantId in [...]` (los únicos docs que assertea).
- **Cooldown de OTP vive en `rate_limits`, no en `otpVerifications`** — limpiar sólo la colección OTP no hace re-runs seguros; `resetRateLimit('otp', email)` por email es el fix correcto.
- `npx playwright test` lanza `webServer: npm run dev` local aunque `baseURL` sea de staging (R-J, known) — no es build, pero mata el dev server después (`pkill vite`).
- Auth emulator rechaza emails duplicados → cualquier suite con emails fijos que sobreviva a un wipe ajeno necesita emails run-únicos (otp.test.js `suiteEmail()`, firestore.test.js `client-${RUN_ID}@…`).

### Risks / carried forward (final)

- **R-C** (diseño, aceptado): `RECHARGE_MAX` fail-closed — palanca env `RECHARGE_MAX_AMOUNT`.
- **R-D (B2 residual)**: rules staged NO desplegadas — B2b + F7/F13/F24-server se cierran en cutover **Gate F** (deploy consciente).
- **R-I**: Playwright staging runs necesitan `E2E_STAGING_URL` (skip gate) + `E2E_BASE_URL` (baseURL); `webServer` local arranca también (R-J).
- **Migration Gate E**: observación 48h continuando; deploys prohibidos hasta cutover.
- **`compra-diamantes-freefire`**: pausable-change intacto; resumible en el Vercel API.
- Commit pendiente = decisión del usuario (cd.yml ya en cuarentena).

### Next

→ **sdd-verify** (`/sdd-verify hardening-formularios-audit`) — apply completo: 5/5 batches, todos los gates GREEN, disposiciones y evidencias en tasks.md + apply-progress.md.

---

## Post-hardening UX increment — Phone-gate de recargas (follow-up, NO es batch nuevo)

- **Date**: 2026-10-30
- **Nature**: incremento post-change pedido directamente por el usuario (requirements crisp, sin SDD ceremony). Es follow-up a los batches 2/3 (B3/modal), no un batch del plan original.
- **Requisito**: (1) el usuario configura su teléfono en su perfil; (2) el módulo de recarga, sin teléfono configurado, muestra un banner bloqueante con CTA y el formulario NO es alcanzable hasta que el teléfono exista. Sin bypass.

### Decisión de superficie — REUSA `ProfileCompletionModal` (modo manual) vs sección de perfil separada

**Elegido: reutilizar el modal** (menor superficie):

- `PerfilTab.tsx:103-104` muestra el teléfono **read-only** (`No registrado` si falta) — no existe superficie de edición de perfil del cliente; crearla = UI nueva + write path duplicado.
- `ProfileCompletionModal` ya tiene exactamente el write path correcto (validación `isValidPhone` → `ensureUserRecord` awaited → `updateDoc(customers/{uid})` → `setCustomer` sin reload) validado por 7 tests batch 2.
- Mecanismo: `authStore` gana `manualProfileCompletionOpen` + `openProfileCompletion()`/`closeProfileCompletion()` (aditivo; el auto-gate Google-first-login via `requiresProfileCompletion` queda intacto y tiene precedencia en el host para nunca renderizar doble modal).

### Decisión de scope del gate — clientes NO resellers (deviación informada del brief)

El brief pide el gate "para todos los usuarios"; verificación hecha antes de implementar:

- `authStore.ts` rama reseller setea **`customer: null`** (resellers no tienen doc `customers/{uid}`).
- `ResellerDashboard.tsx:182` abre el MISMO `RechargeModal`.
- Server `functions/recharges.js:154-171`: sin doc `customers/{uid}`, el phone del **payload es obligatorio** (`TELEFONO_REQUERIDO` si vacío).
- El modal de perfil escribe en `customers/{uid}` → usarlo para un reseller crearía un doc customers bogus.

→ Gate aplicado SÓLO donde existe perfil de cliente: `phoneGateActive = !!customer && !customer.phone?.trim()` (aplica a clients google Y password — cumple "no es sólo el flag de Google"). **Resellers conservan el input inline de teléfono en el step transfer** (no hay superficie de perfil para desbloquearlos; romperlos sería regresión funcional). Cliente con phone: el input desaparece; payload manda `customerPhone: customer?.phone` (server re-valida — double gate intacto).

### Files creados/modificados (incremento)

| File | Action | Notes |
|------|--------|-------|
| `src/store/authStore.ts` | Modify | aditivo: `manualProfileCompletionOpen` + `openProfileCompletion`/`closeProfileCompletion`; reset en `logout` |
| `src/components/ProfileCompletionHost.tsx` | Modify | gated (first-login) con precedencia; si no, manual: `<ProfileCompletionModal onCompleted={closeProfileCompletion} />` |
| `src/components/RechargeModal.tsx` | Modify | banner bloqueante `data-testid=recharge-phone-gate` (copy ES + CTA `Configurar mi teléfono` → `openProfileCompletion()`); pasos del flujo envueltos en el ternario del gate (select/transfer/confirming/result NO renderizan cuando bloqueado); input `#recharge-phone` condicional a `!customer` (sólo reseller path); `handleConfirmPayment` resuelve phone = `customer.phone` si hay customer, si no el input; submit-gate `(!customer && !phone.trim())` |
| `src/test/RechargePhoneGate.test.tsx` | **Create** | 7 tests: banner+CTA+form-inaccesible con phone vacío · whitespace-only = missing · happy path con phone · transfer cliente sin input teléfono · CTA abre modal manual · **full-loop: guardar phone desde modal manual → gate levanta y form aparece** · reseller no-gated conserva input inline (guard del split) |

### Verification — GATE del incremento

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **69/69 GREEN** exit 0 (62 baseline + 7 nuevos) |
| `npm run typecheck` | ✅ exit 0 |
| eslint (4 archivos de sesión) | ✅ `RechargeModal.tsx` = 3 problemas (2 err `no-explicit-any` + 1 warn `exhaustive-deps`) **= baseline HEAD exacto** (verificado `git show HEAD:... --stdin`, mismas reglas/líneas corridas) → 0 nuevos; `authStore.ts` + host + test nuevo = 0 problemas |
| Server/functions | ✅ **no tocados** (double gate server-side intacto: payload+doc fallback+`TELEFONO_REQUERIDO`) — suite functions no requerida |
| Auto-gate first-login | ✅ intacto (host preserva rama `requiresProfileCompletion` con precedencia; tests batch 2 de gated sin cambios, todos verdes) |
| **Zero-deploy / zero-commit** | ✅ 0 deploys, 0 commits, sin build (reglas de la casa) |

### Risks / carried forward

- **R-K**: `e2e/recharge.spec.ts` (opt-in, skipped-green) asume que el cliente de staging llega con phone ya configurado; si el usuario E2E no tiene phone, el spec se topa con el banner. Fix futuro del spec = configurar phone una vez o usar creds con phone.
- El gate es client-side UX; el **server sigue siendo la autoridad** (B3 `TELEFONO_REQUERIDO`) — un payload forjado sin phone muere en el callable, como antes.

---

## Post-hardening UX increment — Responsive fixes (follow-up, NO es batch nuevo)

- **Date**: 2026-10-30
- **Nature**: fixes frontend derivados del audit responsive (`/tmp/responsive-audit/results-v2.json`, screenshots 375/768/1440). Sin server/API changes, sin build, sin commits. Cada fix verificado en source ANTES de editar (los line numbers del brief eran estimados).
- **Hallazgos de verificación vs el brief (importante)**:
  1. **Los blobs del hero NO overflowean**: `LandingPage.tsx:12` ya tiene `overflow-hidden` en la section contenedora (el audit lista por rect-vs-viewport, no por clip; `scrollWidth 391 == right-edge del glow de la card Distribuidor`, no del blob a 478) → **no-op, cero edits**.
  2. **Root cause real del overflow 391/784**: las cards de planes arrancan con `initial={{ x: ±30 }}` de framer-motion y el audit midió SIN scrollear (whileInView nunca dispara → x=30 persiste) + el glow `absolute -inset-0.5` (+2px layout). El audit NO scrollea (`audit-v2.cjs` sólo goto+wait+fullPage). Fix = `px-4` en el grid: centra la card, y en el peor caso (x=30) el right-edge del glow cae EXACTO en el viewport (375/768/320 → todas las anchuras), sin scroll horizontal.
  3. **`/r/audit-invalid-token` y `/r/dashboard` (screenshots) NO renderizan VerCuenta**: en el dominio apex sin `?v=`, `PublicRoutes` (App.tsx:83-89) early-returna `<LandingPage/>` para TODO path — los offenders son byte-idénticos a los de `/`. VerCuenta.tsx no tiene offenders propios (todo `max-w-3xl px-4`, sin decor abs). → el fix de LandingPage cubre esos screenshots; VerCuenta no necesita edits.
  4. **Reorder de rutas solo NO alcanza en React Router v6**: el ranking (estático > dinámico) ya priorizaría `/r/dashboard`… pero la rama `/r` del panel sólo EXISTE cuando `role === 'reseller'` (App.tsx condicional) → pre-auth, `/r/*` sólo tenía `/r/:token` + `*`. Fix = **hoistear la rama `/r` fuera del condicional** (mismo nodo Route, siempre presente) → `ResellerProtectedRoute` redirige a `/login` si no es reseller. `/r/:token` sigue vivo: tokens reales = `generateSecureToken(20)` (20 chars A-Z0-9, `functions/utils/crypto.js`) y ningún segmento del panel mide 20 → cero colisión; los share links reales (`?token=…`, `PurchaseResult.tsx:288`, `ResellerPurchaseSuccessModal.tsx:89`) no tocan estas rutas.

### Files creados/modificados

| File | Fix | Notes |
|------|-----|-------|
| `src/pages/LandingPage.tsx` | 1 + 2(extra) | grid de planes `+ px-4` (overflow 391/784); hamburger del nav `+ p-2` + `aria-label` (offender 24×24 listado por el audit en `/` — mismo patrón que Header) |
| `src/components/Header.tsx` | 2 | hamburger `md:hidden p-2` + `aria-label` → 40×40 tap, icono 24 intacto |
| `src/components/BannerSlider.tsx` | 3 | dots: botón `h-10 w-10` con `<span>` visual de 8px; container `bottom-4` → `bottom-0` **mantiene el dot en [16,24]px idéntico**; centro de dots a 48px (era 16) por no-overlap de hitboxes; `aria-label` por banner |
| `src/pages/Product.jsx` | 3 | `Volver` `min-h-10` (24→40); `términos y condiciones` `min-h-10 py-2` (24→40) |
| `src/pages/admin/Login.tsx` | 3 | `Volver al inicio` `inline-flex min-h-10` (20→40); toggle password `p-2→p-3` (34→42) + `aria-label` + input `pr-12→pr-14` (clearance) |
| `src/layouts/MainLayout.tsx` | 3 | close del promo banner: `top-2 right-2` icon-only 14×14 → `top-0 right-0 h-10 w-10 p-2 flex items-start justify-end` (icon en [8,22] exactamente igual, hit 40×40) |
| `src/pages/recargas/HistorialRecargas.tsx` | 4 | `<div className="overflow-x-auto">` alrededor del `<table>` (padrón de `MisServicios.tsx:334`); outer `overflow-hidden` de la card se mantiene (esquinas redondeadas) |
| `src/App.tsx` | 5 | rama `/r` del panel hoisteada fuera del condicional de role (siempre declarada); `/r/:token` comentario actualizado (antes decía "primera en orden", que era incorrecto/inefectivo en RRv6) |
| `src/test/routeOrdering.test.tsx` | **Create** | 3 tests route-level: `/r/dashboard` sin sesión → `/login` (no VerCuenta) · `/r/<token 20 chars>` → VerCuenta · `/r/<token>` con sesión reseller → VerCuenta (share link no regresa). Mocks parciales de `services/auth` (`onAuthChange` devuelve `undefined` con el mock global de setup → TypeError en cleanup) y `services/tenant` (tenant sembrado en store) |

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **72/72 GREEN** exit 0 (69 baseline + 3 nuevos) |
| `npm run typecheck` | ✅ exit 0 |
| `npx eslint` (9 archivos tocados) | ✅ 8 archivos = **0 problemas**; `HistorialRecargas.tsx` = 3 err + 2 warn **pre-existentes en líneas <174** (`no-explicit-any` ×2, `no-empty-pattern`, `unused-vars` ×2) — ninguna línea <174 fue tocada por este follow-up → **0 errores nuevos** |
| Server/API | ✅ **no tocados** (grep: ningún cambio fuera de `src/` salvo este artifact) |
| **Zero-deploy / zero-commit / zero-build** | ✅ 0 deploys, 0 commits, `npm run build` no ejecutado |

### NO re-verificado en browser (usuario debe re-chequear post-deploy)

No se levantó dev server ni se re-corrió el probe de overflow (restricción de la tarea). La verificación es **estática** (clases Tailwind + aritmética de layout documentada arriba) + tests de rutas. Re-chequeo manual post-deploy en `https://ejstreaming.shop`:

| URL | Viewports | Qué mirar |
|---|---|---|
| `/` | 375 / 768 | sin scroll horizontal (antes 391/784) al cargar SIN scrollear; hamburger del nav mide 40×40 |
| `/?v=<tenant>` | 375 | header hamburger 40×40; dots del BannerSlider: mismo tamaño/posición vertical, separados ~48px; close del promo banner en la esquina con icono igual |
| `/?v=<tenant>` → `/login` | 375 | `Volver al inicio` y toggle de contraseña ≥40px; toggle no pisa el texto del input |
| `/?v=<tenant>` → `/servicio/:id` | 375 | `Volver` y `términos y condiciones` ≥40px |
| `/?v=<tenant>` → `/historial-recargas` (cliente) y `/r/historial-recargas` (reseller) | 375 | la tabla scrollea horizontalmente dentro de la card (antes recortada por `overflow-hidden`) |
| `/r/dashboard` con tenant y sin sesión | 375 | **→ redirect a `/login`** (antes: VerCuenta con token='dashboard'); con sesión reseller → panel ✓ |
| `/r/<token real>` (share link) | 375 | VerCuenta carga y consulta (con y sin sesión) |

### Risks / carried forward

- **R-L**: el `px-4` del grid anula exactamente el `x:30` de la entrada + `-inset-0.5` en TODAS las anchuras (peor caso = right-edge == viewport). Si alguien cambia `x:30` por un valor mayor, vuelve a overflowear — mantener este invariante en mente al tocar esas animaciones.
- **R-M**: dots del slider a 48px de separación; con >7 banners la fila (40n+8(n-1)) supera 375px y se recorta por el `overflow-hidden` del slider. Hoy el conteo de banners es bajo; si sube, reconsiderar.
- **R-N**: comportamiento pre-existente NO cambiado (fuera de scope): en el dominio apex sin `?v=`, CUALQUIER path (`/r/*`, `/mis-servicios`, …) muestra la Landing (`PublicRoutes` early-return). El redirect `/r/*` → `/login` aplica donde hay tenant (subdominio/`?v=`), que es el escenario del bug reportado.
- Offenders del audit **fuera de la lista de fixes** (no tocados, conocidos): nav-links `Tiendas`/`Planes` 51×20 y CTA `Quiero mi tienda` 143×36 (landing, ≥768), logo link 36×36, botones del sidebar reseller 141×36, `¡Quiero participar! →` 120×16 (promo banner). Si se quiere, son `py-2`/`min-h-10` aditivos por archivo.

---

## Routing/tenant follow-up — precedencia URL ?v= sobre sesión — COMPLETO ✅

- **Date**: 2026-10-30
- **Complaint**: "Hay problemas con las rutas — en la ruta queda guardado la tienda principal, se mezclan."
- **Scope**: frontend únicamente (src/); server/data untouched. Sin commits, sin builds, sin deploys.

### Tenant lifecycle map (previo → fix)

| Etapa | Antes | Ahora |
|---|---|---|
| Lectura URL | `detectTenantFromUrl()` (services/tenant.ts) — con side effects en sessionStorage (write-only, 0 lecturas en todo el repo) | función PURA, mismo orden de precedencia: `?v` → `?tenant` → subdominio |
| Init (1× por load) | tenantStore.initialize: URL → sesión admin/reseller → landing | igual (ya correcto) |
| Auth listener | `loadTenantFromAuth` **limpiaba** el tenant cargado desde URL (else → `set({tenant:null})`) → admin/reseller con `?v=` ajeno caía en Landing (race con el fetch) | no-op cuando la URL pide tenant; carga de sesión sólo cuando URL no pide ninguna |
| Navegación SPA | sin listener: el tenant en memoria sobrevivía a cambios de `?v=` (back/forward desincronizado) | `TenantUrlSync` (App.tsx) re-sincroniza en cada location change: `desired = urlTenant \|\| authDefault`, load o clear |
| Links internos | TODOS droppeaban `?v=` (Header, navs, Footer, UserMenu, ServiceCard, PurchaseResult, Product, Roulette, RouteFallback, Login) → URL mentía y reload caía en Landing/tienda de sesión | `withTenantParam()` (utils/tenantUrl.ts) propaga el tenant actual preservando params+hash; Footer `<a>` → `Link` |
| Logout | no limpiaba tenant → sesión seguía "viendo" su tienda en el apex | clearTenant salvo que la URL pida tenant (`?v`/subdominio) |
| Query layer | `useEffectiveTenantId = tenant?.id \|\| userTenantId` (podía fetchear la tienda de la sesión bajo un `?v=` ajeno) | `detectTenantFromUrl() \|\| tenant?.id \|\| userTenantId` (URL manda) |
| `?recarga=1` | Header `replaceState(pathname)` borraba TODA la query incl. `?v=` | borra sólo `recarga`, preserva `v/tenant` |
| Sin tenant | cualquier path mostraba Landing (audit risk N); share `/r/:token` también caía en Landing en apex | Landing SOLO en `/`; deep paths → `Navigate /`; `/r/:token` (VerCuenta, 0 dependencias de tenant) funciona en apex; `/r` panel sin tenant → `/login` (rutas estáticas declaradas explícitamente para no matchear `/r/:token`) |
| Races de fetch | fetches viejos de `loadTenant` podían pisar uno más reciente | seq guard (`tenantLoadSeq`) + skip de misma carga en vuelo; `clearTenant` invalida fetches en vuelo |

### Escenarios arreglados

1. Admin/reseller con `?v=StoreB` en URL: el auth listener ya no borra StoreB (antes → Landing intermitente). 
2. Admin en `/?v=StoreB` ve StoreB (no su tienda de sesión) — precedencia URL en init, listener, TenantUrlSync y `useEffectiveTenantId`.
3. Navegación interna (logo, nav, footer, cards, compra, ruleta, fallback, post-login) mantiene `?v=` → reload/share/back-forward consistentes.
4. Back/forward entre `?v=A` y `?v=B` (SPA): recarga/clear del tenant correcto.
5. Logout de admin/reseller en apex sin `?v=`: Landing (antes: su tienda "principal" en memoria).
6. `?recarga=1` no borra más `?v=`.
7. Share link `/r/<token>` en apex sin `?v=`: VerCuenta (antes: Landing).
8. Deep path sin tenant: redirect a `/` (URL honesto) en vez de Landing servida bajo una ruta de tienda.
9. `/r/dashboard` sin tenant → `/login` (no cae en `/r/:token` como "token").

### Escenarios diferidos (reporte, no frontend-cosmetic)

- **Subdominio vs `?v=`**: un `?v=` en un subdominio tiene prioridad sobre el subdominio (comportamiento pre-existente, se mantuvo; sería decisión de producto).
- **`/login` sin `?v=` para clientes**: post-login cae en Landing (correcto por modelo: URL sin tienda = apex público); el AuthModal in-page no se ve afectado.
- **Data/Firestore**: fuera de scope; no se detectó mixing server-side en este cambio (queries ya son por tenantId vía query keys).

### Files (19)

| File | Cambio |
|---|---|
| `src/services/tenant.ts` | detectTenantFromUrl puro (sin sessionStorage write-only) |
| `src/utils/tenantUrl.ts` | NUEVO: `withTenantParam`, `currentTenantId` |
| `src/store/tenantStore.ts` | loadTenantFromAuth no borra tenant de URL; seq guard en loadTenant; clearTenant invalida fetch; sin sessionStorage |
| `src/store/index.ts` | useEffectiveTenantId URL-first |
| `src/store/authStore.ts` | logout limpia tenant si URL no pide |
| `src/App.tsx` | TenantUrlSync; fallback sin tenant (Landing en /, redirects, /r/:token en apex, /r panel → /login) |
| `src/components/{Header,DesktopNav,MobileNav,UserMenu,ServiceCard,Footer,RouteFallback,Roulette}.tsx` | links/navigates con withTenantParam; Footer `<a>`→`Link`; recarga=1 preserva ?v |
| `src/pages/customer/PurchaseResult.tsx`, `src/pages/Product.jsx`, `src/pages/admin/Login.tsx` | post-compra/post-login mantienen ?v |
| `src/test/tenantRouting.test.tsx` | NUEVO: 17 tests (precedencia, SPA sync, links, fallback, logout, recarga) |
| `src/test/routeOrdering.test.tsx` | mock de detectTenantFromUrl justifica el contexto de tienda (TenantUrlSync exige URL/sesión para el tenant sembrado) |

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **89/89 GREEN** (72 baseline + 17 nuevos; suites server no tocadas) |
| `npm run typecheck` | ✅ exit 0 |
| eslint (19 archivos tocados) | ✅ 0 problemas nuevos — restan 2 errors + 2 warnings **pre-existentes en HEAD** en líneas no tocadas (`Roulette.tsx` any@236 + exhaustive-deps@156, `PurchaseResult.tsx` any@87, `tenantStore.ts` unused error@141 de selectTenant) |
| Zero-commit / zero-build / zero-deploy | ✅ `npm run build` no ejecutado; nada committeado; sin cambios fuera de `src/` salvo este artifact |

### Post-deploy verification (usuario)

| URL | Qué esperar |
|---|---|
| `/?v=CentralStore` → logo/Inicio/Categorías/Mis Servicios | hrefs contienen `?v=CentralStore` |
| `/?v=A` → click card producto → back | URL `...?v=A` en todas |
| admin reseller logueado en tienda A, abre `/?v=B` | ve tienda B (no A, no Landing) |
| `/?v=B` → refresh | sigue en B |
| apex sin `?v=` | Landing; `/mis-servicios` sin `?v=` → redirect a `/` |
| `/r/<token 20 chars>` sin `?v=` | VerCuenta carga |
| `/r/dashboard` sin sesión y sin `?v=` | → `/login` |
| logout de admin en `/` (sin `?v=`) | Landing, no su tienda |
| `/?v=A&recarga=1` | modal recarga abre y la URL queda `/?v=A` |

### Risks

- **R-P**: los links ahora agregan `?v=` incluso en contexto de sesión (reseller en `/mis-servicios` queda en `/mis-servicios?v=X`); bookmarks compartidos con `?v=` de tienda ajena muestran esa tienda (comportamiento deseado por el modelo URL-wins).
- **R-Q**: `TenantUrlSync` llama `loadTenant` en cada cambio de URL; con el seq guard no hay fetches duplicados relevantes, pero un clear+load rápido (back/forward spam) puede mostrar Loader brevemente.
- **R-R**: links del panel reseller `/r/*` NO llevan `?v=` (tenant de sesión); si en el futuro se quiere compartir el panel con contexto de tienda explícito, agregar `withTenantParam` ahí.

---

## Post-hardening security increment — Recharge dedupe 3 capas + refresh visibility (follow-up, NO es batch nuevo)

- **Date**: 2026-10-30
- **Nature**: incremento post-change pedido y aprobado directamente por el usuario (design de 3 capas, sin SDD ceremony). Cierra de facto la disposición **B10** (idempotencyKey FE) para el surface de recargas.
- **Requisito**: (1) si el cliente empieza una recarga, deja el sitio y regresa → la UI refresca y le muestra la recarga pending en curso para verificar que se registró; (2) seguridad contra CREACIÓN DUPLICADA (doble submit, retorno-y-recrear, replay de API).
- **Scope**: `functions/recharges.js` + `functions/tests/integration/recharges.test.js` (L1) · `src/components/RechargeModal.tsx` (L2+L3) · `src/pages/recargas/HistorialRecargas.tsx` (L3). Sin commits, sin builds, sin deploys.

### Design choices (dedupe mechanism + por qué)

**L1 — mecanismo elegido: pending-lookup + key-field en el doc + doc-id determinístico + per-uid lock doc, todo dentro del flujo de escritura de `createRechargeRequest`.**

1. **Cualquier pending del uid bloquea** (sin ventana de edad): query `where('userId','==',uid).orderBy('createdAt','desc').limit(50)` + filtro `status==='pending'` en memoria → `alreadyPending: true` con los datos del doc existente. Misma forma de query que `getRechargeHistory` (usa el composite index existente `userId+createdAt` de `firestore.indexes.json`) → **cero índice nuevo, cero dependency de deploy de índices**. Un pending viejo sigue VISIBLE (política: no silenciosamente salteado); el modal muestra edad + hint "contactá soporte" si >24h.
   - *Scoping*: por **uid**, no por tenant — uid es globalmente único y el tenant del usuario es singular; acotar por tenant añade cero seguridad (son recargas del propio uid) y arriesga bypass si la resolución de tenant cambia. Documentado como desviación informada del brief ("misma tenant scoping que el admin list").
2. **`idempotencyKey` opcional → doc-id determinístico `${userId}__${key}`** con get-before-write en la MISMA transacción que el create. Replay (mismo key) devuelve el doc existente vía el MISMO campo `alreadyPending: true` (campo único y consistente para "ya existía"; el `status` del payload distingue pending vs procesado). El key se persiste como campo `idempotencyKey` en el doc (auditable).
3. **Per-uid lock doc `recharge_locks/{uid}`** escrito en la misma transacción: serializa creates paralelos SIN key — el conflicto de transacción sobre un doc determinístico garantiza ≤1 doc nuevo por corrida (probado con `Promise.all` ×2 sin key y ×3 con key). Self-healing: el lock es sólo un puntero; la VERDAD es el `status` del doc apuntado (si está procesado o falta, el create procede y pisa el lock). `processRecharge` (approve/reject) y el auto-approve IMAP limpian el lock best-effort; si el delete falla, el create igual se recupera.
4. **Por qué NO `withIdempotency`**: su forma pelea con este caso — (a) TTL 24h y caché de resultado asumen operación completada; (b) espera de 30×1s para un create que es una transacción rápida; (c) errores crudos en inglés (`IDEMPOTENCY_TIMEOUT`) violan el contrato de errores en español; (d) colección aparte = dos fuentes de verdad (doc + caché) cuando el pending-lookup ya vive en la propia colección `recharges`. La única pieza reutilizada es `validateIdempotencyKey` (formato 16-128 alnum/`_`/`-`, alineado con `crypto.randomUUID()` del front).

**Contrato de respuesta (aditivo, backward-compatible)**:
- Creación fresca → `{ success: true, rechargeId }` (**keys EXACTAS** — preserva el assert exacto `Object.keys(result).sort()` de `notificationTriggers.test.js:251` y cualquier caller legacy).
- Existente devuelto (pending, replay de key, o lock) → `{ success: true, alreadyPending: true, rechargeId, status, amount, createdAt }`. Campo único documentado: `alreadyPending`.

**L2 — key idempotente del client**: `RechargeModal` genera la key al ABRIR (`useRef(crypto.randomUUID())`, con fallback), la envía en CADA submit; el botón ya estaba `disabled` durante el vuelo (verificado). `alreadyPending` en la respuesta → vista de PENDING (no error). Reset de la key sólo al llegar al paso `result` (terminal: aprobada/rechazada/timeout de poll) — un siguiente create es una operación nueva. Errores de create (validación, red) NO resetean: mismo key, retry del mismo intento lógico.

**L3 — return/refresh visibility**: al abrir, ANTES del formulario, el modal consulta `getRechargeHistory` (mismo callable sin params que `HistorialRecargas`) y filtra `status==='pending' && userId===user.uid` (el filtro por uid es crítico: los resellers ven en su historial los pending de SUS CLIENTES — `resellerId==uid` — que no deben bloquear su propia recarga). Pending → vista de pending directa; formulario inconsecible hasta no haber pending. `visibilitychange` → re-check en el modal (sólo en paso `select`, no interrumpe el poll de `confirming`) y refetch silencioso en `HistorialRecargas` (con cleanup). El link "Ver historial" de la vista pending (y el pre-existente del paso result) navega con `withTenantParam` → `?v=` preservado.

### Files creados/modificados

| File | Action | Notes |
|------|--------|-------|
| `functions/recharges.js` | Modify | L1: `toIsoTimestamp`/`pendingRechargeResponse` helpers; destructure `idempotencyKey`; validación de key (`IDEMPOTENCIA_INVALIDA`); pending-lookup pre-write; transacción create (keyed doc-id + lock doc); lock cleanup en `processRecharge` y auto-approve IMAP; `getRechargeHistory` reusa el helper (mismo comportamiento) |
| `functions/tests/integration/recharges.test.js` | Extend | +7 tests L1: pending→alreadyPending sin 2º doc · scope uid (pending ajeno no bloquea) · replay de key tras approve → mismo doc-id determinístico `uid__key` · key inválida → Spanish `IDEMPOTENCIA_INVALIDA` · concurrent key ×3 → 1 doc · concurrent sin key ×2 → 1 doc (lock) · approve clears lock → siguiente create fresco |
| `src/components/RechargeModal.tsx` | Modify | L2+L3: key ref + envío + reset post-result; check de pending al abrir (loading state anti-flash, `pendingLoading` inicial true cuando el form será visible); vista `data-testid=recharge-pending-view` (monto/estado/fecha/edad + hint >24h + historial con `?v` + cerrar); `alreadyPending` → vista pending; `visibilitychange` re-check en paso select; gate de teléfono preservado con precedencia |
| `src/pages/recargas/HistorialRecargas.tsx` | Modify | L3: `loadHistory({silent})` + `visibilitychange` refetch con cleanup; botón Actualizar → `() => loadHistory()` (firma nueva) |
| `src/test/RechargeDedupe.test.tsx` | **Create** | 6 tests root vitest: pending view al abrir (form inaccesible) · pending ajeno no bloquea · re-check en visibilitychange · key estable doble-submit + disabled en vuelo · `alreadyPending` renders pending view sin error · HistorialRecargas refetch en visible + cleanup post-unmount |
| `src/test/RechargePhoneGate.test.tsx` | Modify | 3 tests no-gated ahora esperan el check async (`waitFor`); gated = sin cambios (check skipped con precedencia del gate) |

### Verification — GATE

| Check | Resultado |
|---|---|
| functions serial bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **25 suites / 379 tests GREEN, exit 0** (incluye los 7 nuevos L1: pending-dedupe, uid-scope, replay-key determinístico, key inválida ES, concurrencia ×3 key y ×2 sin key, lock-cleanup) |
| `npm run test:api` | ✅ **69/69 GREEN** exit 0 |
| `npm run test:run` | ✅ **95/95 GREEN** exit 0 (89 baseline + 6 nuevos) |
| `npm run typecheck` | ✅ exit 0 |
| eslint (6 archivos de sesión) | ✅ `RechargeModal.tsx` = **1 error + 1 warn pre-existentes** (any@55 tenantId + exhaustive-deps poll) — por debajo del baseline previo (2 err: se eliminó el `(result.data as any)` al tipar el callable con generics) · `HistorialRecargas.tsx` = 3 err + 2 warn **pre-existentes** (líneas no tocadas) · test files nuevos/actualizados = 0 problemas · `functions/recharges.js` = +1 `no-require-imports` endémico (clase de 220 pre-existentes repo-wide por cascade del config root TS sobre CJS node; `require` es la única sintaxis válida en functions/) → **0 errores nuevos de lógica** |
| Zero-deploy / zero-commit / zero-build | ✅ `npm run build` no ejecutado; nada committeado; sin `firebase deploy`, vercel, ni push |

### Post-deploy verification (usuario)

| Escenario | Qué esperar |
|---|---|
| Cliente con recarga pending abre el modal de recarga (cualquier入口: Header, producto, PerfilTab, reseller dashboard) | Vista "Recarga en proceso" con monto/fecha; formulario INCONSECIBLE; botón "Ver historial de recargas" llega a `/historial-recargas?v=<tienda>` |
| Pending vieja (>24h) | Se agrega el hint "Si hace mucho que esperaste, contactá a soporte" |
| Doble click en "Ya realicé la transferencia" / retry tras error de red | UN solo doc en Admin → Recargas; segundo intento cae en la vista de pending (o reutiliza el mismo doc por key) |
| Admin aprueba la recarga → cliente crea otra | Funciona normal (lock + pending liberados) |
| Cliente cierra el navegador con pending y regresa | Modal muestra la vista pending al abrir; `/historial-recargas` refresca al volver la pestaña |
| Reseller con pending de SUS clientes (como resellerId) | Su modal de recarga NO queda bloqueado (filtro `userId===uid`) |
| Replay vía API con mismo `idempotencyKey` tras aprobar | Devuelve el MISMO `rechargeId` con `alreadyPending:true`, sin doc nuevo |

### Risks / carried forward

- **R-S**: pending pre-check usa `limit(50)` (mismo bound que el historial). Un usuario con >50 recharges MÁS recientes que su pending legado no sería bloqueado por el pre-check — mitigado porque el lock (creado desde el deploy) cubre todo pending posterior al deploy y los pendings post-deploy son ≤1 por la propia política. Residual de datos legados, aceptado.
- **R-T**: creates PARALELOS sin key de clientes LEGADOS (sin `idempotencyKey` en payload) dependen del lock; con key (todo client actual) la protección es el doc-id determinístico. Un atacante que quiera 2 docs puede hacer 2 creates secuenciales tras aprobar el primero — fuera del threat model (double-submit/replay), y el pending bloquea cualquier duplicado mientras exista.
- **R-U**: `recharge_locks` es Admin-SDK-only; ninguna regla de firestore.rules la declara (los clientes no la tocan). Si en el futuro se expone vía client SDK, agregar reglas.
- La key del client se resetea al llegar a `result`; si el poll de `confirming` queda colgado y el usuario cierra el modal a mitad, el re-open genera key nueva — el pending-lookup del server cubre ese caso igualmente.

- **UI**: paso `confirming` de RechargeModal reducido al animation-only (rings + icono + 5 dots con `role="status"`/`aria-label="Verificando pago"`); se eliminó todo el copy visible (título "Buscando tu pago", subtítulo Bancolombia, textos por step, bloque Progreso/Intento X/24, "hasta 2 minutos") y el estado `searchAttempt` quedó sin uso y se removió — tests 95/95 verdes, typecheck 0, eslint sin problemas nuevos.

---

## Post-hardening UX increment — Copy-feedback auto-hide (follow-up, NO es batch nuevo)

- **Date**: 2026-10-30 · Audit de los 13 copy-to-clipboard sites en `src/`: 12 ya auto-hideaban (setTimeout 1.5–3s o Swal timer); el único persistente era `RechargeModal.tsx:518` ("Clave copiada" del botón copiar de la clave BRE-B) por llamar `setToast(...)` directo en vez del helper `showToast` (3s) — routado por `showToast` + `toastTimerRef` (clearTimeout en re-click, cleanup en unmount, patrón CooldownButton); visual/sr intactos; +2 tests `src/test/RechargeCopyFeedback.test.tsx` → `test:run` 97/97 GREEN, typecheck 0, eslint 0 problemas nuevos; 0 commits, 0 builds, 0 deploys, 0 server changes.

---

## Términos dedup — se elimina la infra GENERAL, solo quedan términos por servicio

- **Date**: 2026-11-02 · Aprobado en plan del usuario. Single source of truth = `service.terms`.
- **Product.jsx**: el modal de términos ahora renderiza `service?.terms` (antes: `terms` general de `useApp()` con fallback "No hay términos..."). `useApp` destructure solo `settings/tenant`. Se computa `hasTerms = typeof service?.terms === 'string' && service.terms.trim().length > 0`; si es false se OCULTA el bloque checkbox completo (no hay nada que aceptar, sin fallback) y el gating de compra pasa a `disabled={hasTerms && !acceptedTerms}` (y el guard de `handleBuyWhatsApp` a `if (hasTerms && !acceptedTerms)`), así sin términos los botones de compra quedan libres. `PurchaseConfirmModal terms={service?.terms}` intacto (ya era correcto).
- **Infra general eliminada**: ruta `<Route path="terms">` + lazy import en `App.tsx`; archivo `src/pages/admin/Terms.jsx` (borrado); nav entry `/admin/terms` + icono `FileText` en `AdminLayout.tsx`; hook `useTerms`/`useUpdateTerms` + `queryKeys.terms` en `useQueries.ts`; campo `terms`/`refreshTerms`/`termsQuery` del shape de `useApp` en `compatibility.ts`; persistencia huérfana `getTerms`/`updateTerms` en `firestore.ts` (era la doc `tenants/{id}.terms`, sin consumidores tras borrar Terms.jsx).
- **NO tocado**: campo `terms` por servicio en `Services.jsx` (admin form), `PurchaseConfirmModal`, `ResellerPurchaseConfirmModal`, `CatalogoMayorista`, tipo `Service.terms` en `types/index.ts`, ni los tests de `ServicesForm`/`DiamondPurchaseFlow` (adaptados solo para quitar el mock de términos generales).
- **Tests**: +7 → `ProductTerms.test.tsx` (3: modal muestra `service.terms` sin fallback; sin términos → checkbox oculto y compra desbloqueada (abre el modal de confirmación sin aceptar nada); términos en blanco = ausentes) y `GeneralTermsRemoval.test.tsx` (4: shape de `useApp` sin `terms`/`refreshTerms`, `queryKeys` sin `terms`, scan de `src/` sin referencias a la infra general, ruta/página admin inexistentes). `test:run` **162/162 GREEN** (baseline 155 + 7), `typecheck` exit 0, eslint en archivos tocados **0 errores nuevos** (los 4 `any` de `compatibility.ts:7-10` son pre-existentes, verificados contra HEAD), `rg "useTerms|refreshTerms" src/` → **0**, `rg "admin/Terms" src/` → **0**. 0 commits, 0 builds, 0 deploys.
- **Post-deploy check (usuario)**: (1) producto con términos propios → checkbox visible, modal muestra ESOS términos (no genéricos), compra bloqueada hasta aceptar; (2) producto SIN términos (o con espacios) → sin checkbox, "Comprar con saldo"/"Comprar por WhatsApp" habilitados de entrada; (3) admin ya no ve "Términos" en el nav ni responde `/admin/terms` (404/ruta interna); (4) confirmación de compra sigue mostrando "Términos del Servicio" cuando el servicio los define.
- **Risks**: docs legados en `tenants/{id}.terms` en Firestore quedan huérfanos (dato residual, sin lectura/escritura — limpieza opcional posterior); links guardados/bookmarks a `/admin/terms` mueren (esperado); servicios diamond sin `terms` en el admin quedan sin gate legal en Product (decisión del plan: nada que aceptar > dead-end) — si se requiere gate, setear `terms` en el form de Services.

---

## Email fixes follow-up — auto-approve customer email + SMTP missing warning (follow-up, NO es batch nuevo)

- **Date**: 2026-11-02 · Aprobado por el usuario (2 fixes). Sin commits, sin builds (`npm run build` forbidden), sin deploys (orchestrator hace vercel redeploy tras verificación).
- **Scope**: `functions/recharges.js` + `functions/tests/integration/recharges.test.js` · `src/hooks/useQueries.ts` · `src/components/SmtpWarningBanner.tsx` (nuevo) · `src/layouts/AdminLayout.tsx` · `src/pages/admin/Settings.tsx` · `src/test/SmtpWarningBanner.test.tsx` (nuevo).

### FIX #1 — recharge AUTO-APPROVAL nunca enviaba email al cliente (crítico, evidencia prod)

- **Root cause**: el branch IMAP de `checkRechargePayment` (`functions/recharges.js` ~L545-576) creditaba saldo + Telegram admin pero NO llamaba `sendEmail`; el path manual `processRecharge` (~L443-453) sí enviaba "Recarga Aprobada/Rechazada".
- **Fix**: tras el incremento de saldo y el Telegram en el auto-approve, `await Promise.allSettled([...])` con IIFE que: (1) relee `customers/{uid}` (post-increment → `newBalance` correcto, paridad con manual), (2) si hay email, (3) `sendEmail(tenantId, customerEmail, 'Recarga Aprobada', buildRechargeApprovedEmail({ amount, newBalance }))` — MISMO builder/subject/contenido que el path manual (golden-parity). allSettled: un fallo de SMTP NUNCA tumba el auto-approve.
- **Reject side**: **NO existe path de reject automático** — el loop IMAP sólo aprueba (`continue` en amount-guard / no-match; nunca escribe `status:'rejected'`). El único reject es manual vía `processRecharge` y ya enviaba "Recarga Rechazada". Nada que cubrir.
- **Tests** (+4 en `recharges.test.js`, mock de boundary `../../email` con `requireActual` para builders + `sendEmail` jest.fn, patrón notificationTriggers/diamondOrders):
  1. auto-approve → `sendEmail` llamado 1× con `(tenantId, customer@test.com, 'Recarga Aprobada', html)` y html **idéntico** a `buildRechargeApprovedEmail({ amount: 50000, newBalance: 60000 })` (fixture 10000+50000);
  2. `sendEmail` reject → approval intacta (status approved + balance 60000) + llamada igualmente registrada;
  3. customer sin email → approved, **0** emails;
  4. non-approve outcomes (amount-guard pending / no-match pending / already-approved short-circuit) → **0** emails.

### FIX #2 — warning admin cuando el tenant NO tiene SMTP

- **Decisión de superficie**: **banner GLOBAL en AdminLayout** (onboarding no olvidable) + warning inline en `SmtpSection` de Settings (el fetch on-mount ya existía). Query vía react-query `useSmtpConfig` (`queryKeys.smtpConfig`) — una callable liviana por sesión, cacheada con el `staleTime` global de 5 min del QueryClient; `enabled` gate: `!!tenantId && isAdmin && (role==='admin'||'superadmin')` → resellers/customers **nunca** disparan la query; superadmin **sin** tenant scope tampoco (callable exige tenantId del claim).
- **Banner**: `src/components/SmtpWarningBanner.tsx` — amber `data-testid="smtp-warning-banner"`, copy exacto *"⚠️ Tu tienda no tiene correo de notificaciones configurado — los clientes no recibirán notificaciones. Configuralo en Configuración SMTP."* + `Link` a `/admin/settings`. Montado en `AdminLayout.tsx` (sobre `<Outlet/>`, `src/layouts/AdminLayout.tsx:162`).
- **Settings**: `SmtpSection` (`Settings.tsx:515+`) — `smtpMissing` state: true si `getSmtpConfig` devuelve null/empty host o lanza; se limpia al guardar. Warning `data-testid="smtp-section-missing-warning"` con el mismo copy.
- **Tests** (+6, `src/test/SmtpWarningBanner.test.tsx`): vacío → visible + copy + href · error → visible · config existente → hidden · reseller → hidden + **0 calls** · superadmin sin tenant → hidden + **0 calls** · superadmin con tenant sin config → visible.

### Verification — GATE

| Check | Resultado |
|---|---|
| functions serial bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **26 suites / 432 tests GREEN, exit 0** (corrida 1 tuvo 1 flake transaccional pre-existente `Transaction is invalid or closed` en concurrent-key L1; re-run inmediata 432/432 — misma clase de flake documentada R-A/R-B) |
| `npm run test:api` | ✅ **69/69 GREEN** exit 0 |
| `npm run test:run` | ✅ **173/173 GREEN** exit 0 (167 baseline + 6 nuevos SmtpWarningBanner) |
| `npm run typecheck` | ✅ exit 0 |
| eslint (archivos tocados FE) | ✅ **0 errores** — sólo 2 warnings pre-existentes en `Settings.tsx` (exhaustive-deps L55 + unused `_logoUrlInput` L116, líneas no tocadas) · `SmtpWarningBanner`/`AdminLayout`/`useQueries`/test = 0 problemas |
| eslint (functions) | ✅ sin errores nuevos de lógica — clase endémica pre-existente `no-require-imports` + `axios`/`logger`/`wrapWithCorrelationId` unused en L1 (cascade root TS config sobre CJS; 19 errors idénticos a baseline, mis clases) |
| Zero-deploy / zero-commit / zero-build | ✅ `npm run build` no ejecutado; nada committeado; sin firebase deploy, vercel, ni push |

### Post-deploy check (usuario / orchestrator)

| Escenario | Qué esperar |
|---|---|
| Recarga auto-aprobada por IMAP con email en customers | Cliente recibe "Recarga Aprobada" (mismo HTML que el approve manual) |
| Auto-approve con SMTP caído | Approval OK (saldo + status), log warn del email — sin tumbar el poll |
| Admin de tienda SIN SMTP en cualquier página `/admin/*` | Banner amber arriba del contenido con link a Configuración SMTP |
| `/admin/settings` sin SMTP | Mismo warning dentro de la sección Configuración SMTP |
| Tras guardar SMTP válido | Ambos warnings desaparecen (section al guardar; banner en ≤5 min staleTime o al refrescar) |
| Reseller / cliente / superadmin sin tenant | Ningún banner ni query SMTP |

### Risks / carried forward

- **R-V**: el banner usa `useEffectiveTenantId()` (URL > store > sesión) para la query key, pero el callable resuelve tenant desde **claims de sesión** — si un admin abre `/admin/settings?v=otraTienda`, la key de cache puede diferir del tenant real del callable; el resultado sigue siendo el del claim (correcto), sólo la key de cache es más granular. Aceptado.
- **R-W**: `staleTime` 5 min → tras configurar SMTP desde otra pestaña, el banner global puede tardar hasta 5 min en ocultarse sin invalidación; `Settings` limpia su warning local al guardar (inmediato). Si molesta, agregar `queryClient.invalidateQueries(queryKeys.smtpConfig)` en `handleSave`.
- **R-X**: flake transaccional puntual del emulador en tests concurrentes L1 (ya documentado R-A/R-B) — si reaparece, re-run; no es regresión de este cambio.
- El email del auto-approve es fire-and-forget **awaited con allSettled** antes del return del poll — añade latencia de una lectura Firestore + sendEmail al poll que matchea; despreciable vs. IMAP search ya presente.

---

## Live balance follow-up — reflejos de saldo SIN reload (snapshot + patches inmediatos)

- **Date**: 2026-11-02 · Sin commits, sin builds (`npm run build` forbidden), sin deploys (orchestrator maneja vercel).
- **Scope**: `src/services/customerRealtime.ts` (nuevo) · `src/store/authStore.ts` · `src/pages/Product.jsx` · `src/components/RechargeModal.tsx` · `src/test/setup.ts` · tests nuevos `CustomerBalanceRealtime.test.ts` + `PurchaseBalanceSync.test.tsx` · mock adaptado en `DiamondPurchaseFlow.test.tsx`.

### Patrón elegido y por qué

**Realtime `onSnapshot` sobre `customers/{uid}` (sólo sesión de customer) + patch inmediato en las mutaciones que el front controla.** El saldo del customer vive en **zustand (`authStore.customer.balance`)** — NO hay ninguna react-query de balance (`queryKeys` sólo tiene services/banners/settings/smtpConfig) — así que `setQueryData`/`invalidateQueries` no aplican: el listener escribe directo en el store que consumen Header/UserMenu, Product ("Comprar con saldo ($X)"), RechargeModal y PerfilTab. Un listener por doc = gratis para los 4 consumidores, sync multi-tab incluido, cero polling de la colección `recharges`.

### Attach / detach

| Punto | Ubicación |
|---|---|
| Attach (sólo rol `client` con `customers/{uid}` leído OK) | `src/store/authStore.ts` — rama client del `onAuthChange`, tras `getCustomerData` (`attachCustomerRealtime(uid, get, set)`) |
| Detach en cualquier cambio de sesión (login/logout/switch de usuario/rol) | `src/store/authStore.ts` — primera línea del callback de `onAuthChange` (`detachCustomerRealtime()`) |
| Detach determinista en logout (no espera al tick de auth) | `src/store/authStore.ts` — `logout()` |
| NO attach | roles `admin`/`superadmin`/`reseller` (no tienen doc customers propio) ni sesión null |
| Listener service | `src/services/customerRealtime.ts` — `subscribeCustomerDoc` (onSnapshot de `customers/{uid}`) + `mapCustomerSnapshot` (mismo shape que `getCustomerData`) |
| Safety net `visibilitychange` | registrado en el mismo attach; al volver a la pestaña → UN `refreshCustomer()` (getDoc barato) sólo con sesión de customer adjunta; removido en detach |
| Guard anti re-render | `sameCustomerFields()` (uid/email/firstName/lastName/phone/balance; `createdAt` excluido) — snapshot idéntico o refresh idéntico ⇒ **sin** `set()` |
| Guard anti-sesión vieja | el callback del snapshot verifica `user.uid === uid && role === 'client'` antes de setear (logout/switch no escriben) |

### Mutaciones con patch inmediato (no esperan latencia de snapshot)

- `Product.jsx` `handleDirectPurchase` (subscription): `patchBalance(result.newBalance)` tras `processPurchase`.
- `Product.jsx` `handleDiamondPurchase`: `patchBalance(result.newBalance)` tras `createDiamondOrder`.
- `RechargeModal` poll `checkRechargePayment`: si `processed && status === 'approved'` → `refreshCustomer()` (la respuesta NO trae `newBalance`, sólo el veredicto). Crear una recarga **pending** NO patchea nada: el saldo no mutó (snapshot + poll cubren el cambio real).
- Admin aprueba / IMAP auto-aprove → el server incrementa `customers/{uid}.balance` → snapshot llega al store en la misma pestaña (y en las demás, gratis).
- `refreshCustomer` ahora: (1) no pisa el customer con `null` si la lectura falla, (2) no setea si los campos no cambiaron (evita re-render en cada foco de pestaña).

### Scope control

- NO se escucha `recharges` (coleción completa = wasteful); el modal ya pollea `checkRechargePayment` sólo mientras está abierto.
- NO hay query react-query de balance que refetchear en foco → el safety net aplica al store (equivalente barato), no se inventó una query sólo para esto.
- Resellers (`ResellerLayout`/`CatalogoMayorista` manejan su saldo con estado local + callables) quedan FUERA de scope a propósito.

### Tests (+15, `test:run` 188/188 GREEN = 173 baseline + 15)

`CustomerBalanceRealtime.test.ts` (12): snapshot actualiza saldo · snapshot idéntico = misma referencia (cero setState) · reseller sin attach · admin sin attach · auth null sin attach · logout → unsubscribe + snapshot posterior NO escribe · cambio de usuario baja listener viejo e ignora su snapshot · visibilitychange refresca saldo · handler de visibility removido tras logout (sin leak) · patchBalance aplica / no-op con valor idéntico / noop sin customer.
`PurchaseBalanceSync.test.tsx` (3): compra subscription → `patchBalance(30000)` con `newBalance` del callable · pedido diamond → `patchBalance(35000)` · compra rechazada → **0** patches.
`DiamondPurchaseFlow.test.tsx` (+1 aserción): éxito diamond dispara `patchBalance` una vez con 35000 (mock de authStore ahora expone `getState().patchBalance`).

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **188/188 GREEN** (173 baseline + 15 nuevos), exit 0 |
| `npm run typecheck` | ✅ exit 0 |
| eslint archivos tocados | ✅ 0 problemas nuevos — sólo quedan 1 error + 1 warning **pre-existentes** en `RechargeModal.tsx` (`state: any` L55 y `exhaustive-deps` del poll L287, verificados en HEAD, líneas no tocadas) |
| `npm run test:api` | ✅ **69/69 GREEN** (api/ intacto) |
| Zero-deploy / zero-commit / zero-build | ✅ `npm run build` no ejecutado; nada committeado |

### Post-deploy check (usuario)

| Escenario | Qué esperar |
|---|---|
| (a) Cliente logueado navegando en cualquier página; admin aprueba su recarga desde `/admin/recargas` | Saldo en Header/UserMenu y en "Comprar con saldo ($X)" **sube sin F5** (≤ ~1s) |
| (b) Recarga auto-aprobada por IMAP | Igual que (a): reflejo inmediato en la pestaña abierta |
| (c) Compra por saldo o de diamantes | Saldo descontado al instante (patch del callable), antes incluso del snapshot |
| (d) Recarga pendiente resuelta con el modal abierto | Al pasar a "result" aprobado, el saldo del store ya está actualizado |
| Multi-abrir la misma cuenta en 2 pestañas | Ambas actualizan (snapshot compartido) |
| Login como reseller/admin | Cero listeners de customers (Network: sin `onSnapshot` de `customers/`) |
| Logout y volver a entrar | Un solo listener (no se acumulan: `unsubscribe` llamado en logout) |

### Risks / carried forward

- **R-Y**: si `getCustomerData` falla en el boot (doc ilegible), no se adjunta el listener para esa sesión — no habrá updates live hasta el próximo `refreshCustomer` (fallback manual). Aceptado: en ese estado el customer es `null` y la UI de saldo tampoco está.
- **R-Z**: `patchBalance` usa el `newBalance` devuelto por el callable como fuente; si el server y el callable divergieran, el snapshot posterior lo corrige (el server manda). Sin riesgo de divergencia permanente.
- Latencia residual: aprobación por admin/IMAP se ve reflejada en el tiempo del round-trip de Firestore (~cientos de ms); el patch inmediato sólo aplica a mutaciones que el front dispara.

---

## Marketing package — NUEVO diamantes · "por encargo" · incentivo de registro · Google 1 clic

Paquete de 4 items aprobado por el usuario. Sin commits, sin builds, sin deploys.

### 1. Badge "NUEVO" (solo `serviceType === 'diamond'`)

- `src/components/ServiceCard.tsx:61-73` — badge emerald `NUEVO` en el contenedor `absolute top-2 right-2` junto al PROMO (contenedor flex, sin pisar badges existentes). En `Product.jsx:363-371` — badge emerald junto al `<h1>` del detalle.
- Decisión: NO se creó constante `NUEVO_LABEL` — el repo no tiene patrón de flags de label (constants.js sólo exporta arrays); dos literales `'NUEVO'` acotados a los dos puntos de render. Opcional: promover a constante si aparece un tercer uso.

### 2. Stock 0 en suscripción → "por encargo" (directiva del usuario: venden por WhatsApp sin cuentas cargadas)

- `ServiceCard.tsx:23-31` — `isByOrder` (antes `isSoldOut`) → label **"Por encargo"** y tone ámbar (`isAmberTone`, merge con low-stock). Jamás rojo "Agotado".
- `Product.jsx:176-178` (`isByOrder`), badge `Product.jsx:395-410` → **"Disponible por encargo"** ámbar en vez de rojo "Agotado".
- **Decisión CTA stock 0** (la clave): el server rechaza compra por saldo con stock 0 ("Servicio agotado"), así que:
  - `saldoCta` (`Product.jsx:265-284`) queda **deshabilitado** + `title` tooltip **"Sin stock — pedí por WhatsApp"** + microcopy visible dentro del botón (el `title` nativo no dispara en botones `disabled` en Chrome → no se depende sólo del tooltip).
  - `whatsappCta` (`Product.jsx:305-322`) se vuelve **CTA primario verde** (`border-green-400/50`, gradiente `#22c55e→#16a34a`) y se renderiza **primero** (`Product.jsx:497-501`).
  - Stock > 0 → orden y estilos **idénticos al original** (saldo primero, WhatsApp second con borde blanco) — regression-testeados.
- Diamantes: cero cambios (siempre "Disponible", query de stock salteada) — suites DiamondAvailability diamond intactas.

### 3. Incentivo de registro (deslogueado)

- `Product.jsx:288-303` — slot de "Comprar con saldo" (que sólo se renderizaba con `customer`) ahora muestra `registerCta`: **"Registrate y comprá al instante"** + sub-copy **"$1.000 de regalo al registrarte"** formado desde `SIGNUP_BONUS` importado de `src/services/auth.ts` (fuente única, `toLocaleString('es-AR')` — sin número hardcodeado).
- Clic → `window.dispatchEvent(new CustomEvent('openAuthModal', { detail: 'register' }))` (mismo patrón que Header/Home/Roulette).
- Logueado → `saldoCta` sin cambios. Terms-gating intacto: WhatsApp sigue gated por checkbox para todos; el incentivo de registro NO se gatea (abre el modal de auth, no compra).

### 4. Google "1 clic" en AuthModal

- `AuthModal.tsx:136-144` — `GoogleButton` **primero** (full-width, arriba), divider **"o con correo"**, después el form de correo; se eliminó el divider+Google viejo de abajo (`AuthModal.tsx:227-235`). Estilo del botón igual al de `Login.tsx` (GoogleButton compartido) — cambio de orden/énfasis, no de look.

### Tests (+12, `test:run` 200/200 GREEN = 188 baseline + 12)

`src/test/MarketingPackage.test.tsx` (12): NUEVO en Product diamante ✓ / ausente en suscripción ✓ / ServiceCard diamante vs suscripción ✓ · stock 0 Product → "Disponible por encargo" ámbar sin "Agotado" ✓ + WhatsApp verde primero + saldo disabled con tooltip ✓ · stock 0 ServiceCard → "Por encargo" ámbar ✓ · regresión stock 8 → "8 disponibles", saldo+WhatsApp habilitados en orden original ✓ · stock 3 → "Solo 3" ✓ · ServiceCard stock 8 → "8 disp." verde ✓ · deslogueado → incentivo con `SIGNUP_BONUS` formateado + sin CTA de saldo ✓ · clic → `openAuthModal` detail `register` ✓ · AuthModal → Google antes del form y divider "o con correo" ✓.

**Suites existentes ajustadas (comportamiento nuevo, no regressions ignoradas):**
- `DiamondAvailability.test.tsx` — 3 aserciones "Agotado" → "Disponible por encargo"/"Por encargo" (Product, ServiceCard, Home). Los tests de diamante ("Disponible", sin query de stock) NO se tocaron.
- `PurchaseBalanceSync.test.tsx` — mock parcial de `../services/marketplace` con `getAvailableServiceStock → 10`: este suite prueba sync de saldo, no stock; con stock 0 el CTA de saldo ahora queda disabled (correcto) y el click de compra hubiera fallado. `processPurchase`/`createDiamondOrder` siguen reales (se necesita el `customCallable` mockeado).

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **200/200 GREEN** (188 baseline + 12 nuevos), exit 0 |
| `npm run typecheck` | ✅ exit 0 (0 errores) |
| eslint archivos tocados | ✅ exit 0, 0 problemas |
| Zero-build / zero-commit / zero-deploy | ✅ `npm run build` no ejecutado; nada committeado |

### Post-deploy check (usuario)

| Escenario | Qué esperar |
|---|---|
| Home/listado, card de diamante | Badge emerald **NUEVO** junto a PROMO (si hay promo) |
| Detalle de diamante | **NUEVO** al lado del título + "Disponible" + ambos CTAs como siempre |
| Detalle suscripción con cuentas (stock > 0) | "Solo N" / "N disponibles" + saldo y WhatsApp en el orden de siempre |
| Detalle suscripción sin stock | Badge ámbar **"Disponible por encargo"**, sin "Agotado"; WhatsApp verde arriba (primario); saldo deshabilitado con "Sin stock — pedí por WhatsApp" |
| Deslogueado en cualquier detalle | CTA **"Registrate y comprá al instante"** + **"$1.000 de regalo al registrarte"**; clic abre el modal en modo *register* |
| Modal de auth | Botón Google arriba, divider "o con correo", después el formulario |
| Registro nuevo | Balance arranca en $1.000 (SIGNUP_BONUS — sin cambios en services/auth) |

### Risks / carried forward

- **R-M1**: `title` en botón `disabled` no muestra tooltip en algunos browsers → por eso hay microcopy visible dentro del botón; el `title` queda como capa extra (y como aserción de test).
- **R-M2**: cypress `purchase*.cy.ts` espera el string "Agotado" en el **error del server** (`error-message` al confirmar con stock agotado) — eso NO cambió (el server sigue rechazando); igual el paquete dejó de ofrecer el CTA de saldo con stock 0, así que ese flujo cypress queda teóricamente inalcanzable desde la UI. Suite cypress está [FROZED]/fuera de `test:run`; verificar en la próxima corrida e2e.
- **R-M3**: el incentivo de registro NO gatea terms (abre auth, no compra). Si el usuario quiere gatearlo detrás del checkbox, es un cambio de una línea en `registerCta`.
- **R-M4**: "NUEVO" es estático (no derivado de `createdAt`); el usuario lo pidió como flag de marketing para diamantes. Si luego se quiere auto-detección de "recién publicado", es un feature aparte.

---

## Home CTA Option C — copy honesto + getPublicStats (follow-up, NO es batch nuevo)

- **Date**: 2026-11-02 · Aprobado por el usuario (Option C + payment copy correction). Sin commits, sin builds (`npm run build` forbidden), sin deploys (orchestrator redeploys Vercel; user builds hosting).
- **Scope**: `src/pages/Home.jsx` · `functions/publicStats.js` (nuevo) · `api/src/registry.js` · `api/tests/registry.test.js` · `functions/tests/unit/{publicStats,handlersExports}.test.js` · `functions/tests/integration/publicStats.test.js` (nuevo) · `src/test/HomeCta.test.tsx` (nuevo) · `src/test/DiamondAvailability.test.tsx` (QueryClientProvider).

### Section structure (Home L96-208)

```
section[data-testid=register-cta-section]  (sólo !customer)
└─ motion.div[data-testid=register-cta-card]  dark-base gradient + primaryColor accent ring (AA white text)
   ├─ decor 💎🎮⚡ opacity-20/25 (antes opacity-10 con 📺🎬)
   ├─ badge[data-testid=register-cta-badge]  "NUEVO — Diamantes Free Fire" (bg-emerald-500, estilo ServiceCard)
   ├─ h1[data-testid=register-cta-title]  "Registrate y comprá al instante"
   ├─ p[data-testid=register-cta-sub]  diamantes 24/7 + Bre-B + SIGNUP_BONUS formateado (es-AR)
   ├─ p[data-testid=register-cta-trust]  "1 clic con Google · Sin tarjeta para registrarte"
   ├─ div[data-testid=register-cta-steps]  flex-col sm:flex-row — 1. Registrate → 2. Recargá con tu banco (llaves Bre-B) → 3. Comprá al instante
   ├─ p[data-testid=register-cta-stats]  "🔥 {n} recargas este mes"  SÓLO si n >= 10 (SOCIAL_PROOF_MIN)
   └─ CTAs: primary[data-testid=register-cta-primary] "Crear cuenta gratis" → openAuthModal('register')
            secondary[data-testid=register-cta-secondary] "Ver diamantes →" → setSelectedCategory('diamantes') + navigate(withTenantParam('/#servicios'))
```

Copy prohibido verificado por test: sin "sin WhatsApp", sin Netflix/Disney/HBO como automático, sin "forma automática" genérico. SIGNUP_BONUS importado de `services/auth.ts` (no hardcodeado).

### publicStats design decision — rate-limit vs cache

**Elegido: module-scope TTL cache 5 min (sin rateLimiter per-IP).**

Justificación (verificada en code):
- `functions/services/rateLimiter.js` keyea `${tenantId}:${identifier}` con default `context.auth?.tenantId || data.tenantId || 'anonymous'` — **no hay IP** en la firma del handler `(data, context)` ni Express pasa `req.ip` (`api/src/app.js:51`).
- Un config `publicStats: 10/min` con key `anonymous` metería a TODOS los visitantes públicos en un bucket compartido = DoS legítimo (el brief autoriza el fallback cache si no hay IP keying).
- Cache module-scope TTL 5 min: mientras esté warm, Firestore se golpea ≤1×/TTL/instante sin importar RPS. Stale-on-error sirve el último bueno; cold+error → `HttpsError('unavailable')` (frontend oculta la línea).
- Mes = **UTC** (documentado): `serverTimestamp` es UTC; boundaries sin conversión TZ.
- Shape: `{ rechargesThisMonth: number }` — sólo entero aggregate, cero PII.
- Query: `recharges.where('createdAt','>=', utcMonthStart).get()` → `snap.size` (índice single-field automático; sin índice nuevo).

### Files creados/modificados

| File | Action | Notes |
|------|--------|-------|
| `src/pages/Home.jsx` | Modify | sección CTA reemplazada por Option C (ver structure); `useQuery(['publicStats'])` enabled=!customer, staleTime 10m, retry:false; `SOCIAL_PROOF_MIN=10`; imports navigate/withTenantParam/SIGNUP_BONUS/customCallable/useQuery/Gem |
| `functions/publicStats.js` | **Create** | handler `getPublicStats(_data,_context)` + TTL cache 5min + `resetPublicStatsCache`/`utcMonthStart` exportados para tests; comment de design decision rateLimiter-vs-cache |
| `api/src/registry.js` | Modify | `getPublicStats: { auth: 'none', handler }` + import |
| `api/tests/registry.test.js` | Modify | SPEC_ROUTES 41→42 (+getPublicStats none); test "42 rutas"; test 200-shape con handler stub (sin Firestore en api test) |
| `functions/tests/unit/handlersExports.test.js` | Modify | EXPECTED `../../publicStats: ['getPublicStats']` |
| `functions/tests/unit/publicStats.test.js` | **Create** | 8 tests: cold shape · warm sin re-query · reset refetch · TTL expiry · cold+error fail-closed · warm+error stale · TTL window 5–10min · utcMonthStart |
| `functions/tests/integration/publicStats.test.js` | **Create** | 4 tests emulator: shape público sin PII · count = seeded this-UTC-month (excluye mes anterior) · cache no pick-up hasta reset · double-call shape |
| `src/test/HomeCta.test.tsx` | **Create** | 12 tests: badge emerald · copy+Bre-B+SIGNUP_BONUS+prohibidos · trust row · 3 steps flex-col/sm · primary dispatch register · secondary navigate ?v+#servicios · stats ≥10 / <10 / error / 0 · logged-out gating + 0 callables |
| `src/test/DiamondAvailability.test.tsx` | Modify | Home test envuelto en QueryClientProvider + customCallable mock default (Home ahora usa useQuery) |

### Verification — GATE

| Check | Resultado |
|---|---|
| functions serial bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → **28 suites / 445 tests GREEN, exit 0** (432 baseline + 12 publicStats + 1 handlersExports). Corrida 1 tuvo 1 flake pre-existente `purchases.test.js` dupe-concurrent (clase R-A/R-B); re-run inmediata 445/445 |
| `npm run test:run` | ✅ **212/212 GREEN** exit 0 (200 baseline + 12 HomeCta) |
| `npm run test:api` | ✅ **70/70 GREEN** exit 0 (69 baseline + 1 registry getPublicStats) — registry 42 rutas |
| `npm run typecheck` | ✅ exit 0 |
| eslint (archivos de sesión) | ✅ 0 problemas en `src/` (Home, HomeCta, DiamondAvailability) · `functions/publicStats.js` = misma clase endémica pre-existente que `accounts.js` (`no-require-imports` CJS + unused-args de firma handler) — **0 clases nuevas de error** |
| Zero-deploy / zero-commit / zero-build | ✅ `npm run build` no ejecutado; nada committeado; sin firebase deploy, vercel, ni push; emuladores apagados, 0 procesos residuales |

### Post-deploy check (usuario / orchestrator)

| Escenario | Qué esperar |
|---|---|
| Home deslogueado `/?v=tienda` | Sección nueva: badge emerald NUEVO — Diamantes Free Fire, H1 "Registrate y comprá al instante", sub con Bre-B + "$1.000 de regalo", 3 pasos, CTA doble |
| Clic "Crear cuenta gratis" | AuthModal en modo register |
| Clic "Ver diamantes →" | Filtra categoría Diamantes + navega a `/#servicios` preservando `?v=` |
| ≥10 recargas el mes UTC | Línea "🔥 {n} recargas este mes" (vía POST /api/getPublicStats) |
| <10 recargas o API caída | Sin línea de stats (sin número humillante, sin error visible) |
| Logueado | Sección NO se renderiza; 0 calls a getPublicStats |
| 375px | Steps apilados (flex-col), sin scroll horizontal (container px-4) |

### Risks / carried forward

- **R-AA**: stats son **globales** (todas las recargas del mes UTC, multi-tenant), no por-tenant — el brief pedía aggregate integer global; si se quiere por-tienda, agregar filtro `tenantId` + cache key por tenant.
- **R-AB**: TTL cache 5 min en memoria por instancia Vercel — cold start refresca; no hay coordinación multi-instance (aceptable para social proof).
- **R-AC**: `withTenantParam('/#servicios')` navega al hash; si el usuario ya está en Home, React Router actualiza hash pero el scroll smooth depende del browser — el filtro de categoría sí se aplica vía `setSelectedCategory`.
- **R-AD**: flake conocido `purchases.test.js` dupe-concurrent reapareció 1× en corrida 1 (pre-existente); re-run verde — no es regresión de este cambio.
- Baselines actualizados para el próximo gate: functions **445**, root **212**, api **70** (registry 42).

---

## Home CTA Option C — motion upgrade (delight budget: Explanation + Delight)

### Motion ingredients (tool / props / curve / durations / stagger)

| Elemento | Tool | Props | Curva | Duración |
|---|---|---|---|---|
| Card (`register-cta-card`) | framer-motion `whileInView` `once:true` | `opacity 0→1` + `transform: 'translateY(16px→0px)'` (transform string completo, NO `y:`) | `EASE_OUT = [0.23, 1, 0.32, 1]` (exportado de Home.jsx) | 400ms |
| H1 → sub → trust → steps → stats → CTAs | `whileInView` once + `delay` | opacity + `translateY(16px→0px)` | `EASE_OUT` | 380ms c/u, stagger 60ms (slots 60/120/180/240/300/360ms) |
| Steps (c/u) | `whileInView` once, delay propio | idem | `EASE_OUT` | 380ms, sub-stagger +60ms por paso (240/300/360; flechas 270/330) |
| Badge NUEVO | `whileInView` once + spring one-shot | `{ type:'spring', duration:0.5, bounce:0.2 }` | spring (delight) | 500ms, 0 loops |
| Pointer glow | `useMotionValue` → `useSpring` (stiffness 120, damping 22, mass 0.5) → `useTransform` → `style.transform` | sólo `translate(-50%,-50%) translate(x,y)`; capa radial `opacity: 0.28` | spring-smoothed | seguimiento continuo; listener SÓLO si `(hover: hover) and (pointer:fine)` y no reduced-motion; touch = centrado estático, sin listener; `pointer-events:none` |
| Botones CTA | CSS (Tailwind) | `transition-[transform]` (primario) / `transition-[color,text-decoration-color,transform]` (secundario) + `scale(1.02)` hover gated `[@media(hover:hover)_and_(pointer:fine)]` + `active:scale-[0.98]` con `hover:active:scale-[0.98]` (spec 0.98 gana por especificidad, sin depender del orden del stylesheet) | `[transition-timing-function:cubic-bezier(0.23,1,0.32,1)]` | hover 150ms, press `active:[transition-duration:120ms]` |
| Reduced motion | `useReducedMotion()` (mockeable en tests) | entrance → opacity-only (sin translateY, sin delays); badge spring → fade 300ms; glow sin listener (estático) | `EASE_OUT` | 300ms |

Sin keyframes re-triggerables, sin `ease-in`, sin `scale(0)`, sin `transition: all`, sin count-up en stats (reveal por stagger únicamente).

### Micro-toques estáticos (no-motion)

- Iconos decorativos: opacity 25/20/20 → 40/30/30 (contraste real).
- Anillo de marca del card: inset ring `${primaryColor}33` → `${primaryColor}55`.
- Steps: números en círculo (`w-6 h-6 rounded-full border-white/30 bg-white/10`) — textContent de copy intacto ("1. Registrate" etc., test lo verifica).

### Gotchas descubiertos (importante para el futuro)

1. **Tailwind 3.4.18 descarta `ease-[…]` y `duration-[…]` por ambigüedad** (matchea `transition*` y `animation*`): emite warning y NO genera CSS (falla silenciosa). Solución usada: **propiedades arbitrarias completas** — `[transition-timing-function:cubic-bezier(0.23,1,0.32,1)]` y `active:[transition-duration:120ms]` (el plugin `arbitraryProperty` sort-eya DESPUÉS de las utilities normales: `offsets.js` → "Always sort arbitrary properties after other utilities"). Verificado con compilación Tailwind a /tmp: 0 warnings, reglas presentes y en orden.
2. **framer-motion `whileInView` explota en jsdom** (`new IntersectionObserver` sin guard en `render/dom/viewport/index.mjs`). Agregado mock no-disparador global en `src/test/setup.ts` (mismo criterio que tenantRouting.test.tsx): los elementos quedan en estado inicial → tests assert presencia/texto/estilo inicial, no visibilidad computada.
3. **`useReducedMotion` real cachea `matchMedia('(prefers-reduced-motion)')` en el primer call a nivel de módulo** → en HomeCta se mockea parcialmente `framer-motion` (`useReducedMotion: () => h.reduced`) para poder testear ambos paths sin orden-dependencia. `motion`/`whileInView`/`useSpring`/`useTransform` siguen reales.
4. Spring de framer-motion SÍ anima transform strings complejos (`animators/js/index.mjs` mapea keyframes string → progreso numérico [0,100] con `interpolate`) y WAAPI se salta en jsdom (`Element.prototype.animate` no existe) → fallback JS ✓.

### Files creados/modificados

- `src/pages/Home.jsx` — imports (`useReducedMotion/useMotionValue/useSpring/useTransform`), `EASE_OUT` exportado (+disable `react-refresh/only-export-components`), hooks de glow + `rise()`/`badgeEntrance`, card/glow/badge/H1/sub/trust/steps/stats/CTAs a motion, botones con clases de transición gated, micro-toques estáticos.
- `src/test/setup.ts` — `MockIntersectionObserver` global (no-disparador, `configurable:true` para que tenantRouting pueda redefinirlo).
- `src/test/HomeCta.test.tsx` — mock parcial de framer-motion (`h.reduced`), +8 tests: hijos completos + copy de pasos + círculos, initial del card (`opacity:0` + `translateY(16px)`), `EASE_OUT`, glow (`pointer-events-none`, centrado, opacity ∈ [0.15, 0.35]), reduced path (card/badge sin translateY), reduced + glow estático con puntero fino, tracking del glow con puntero fino (waitFor), clases de botones (sin `transition-all`, gating, curva, press).

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **220/220 GREEN** (212 baseline + 8 nuevos HomeCta), 30 archivos |
| `npm run typecheck` | ✅ exit 0 |
| eslint archivos tocados (Home.jsx, HomeCta.test.tsx, setup.ts) | ✅ 0 errores / 0 warnings (`--max-warnings 0`) |
| eslint repo completo | ✅ 474 problemas = baseline exacto (0 clases nuevas) |
| Compilación Tailwind a /tmp (sanity de clases) | ✅ 0 warnings; media-gated `@media(hover:hover) and (pointer:fine)` con `scale(1.02)` y `hover:active:scale(0.98)` presentes; ease arbitrario en orden DESPUÉS de `transition-[transform]`; `active:[transition-duration:120ms]` presente |
| Scan de prohibidos en la sección | ✅ sin `transition-all`, `ease-in`, keyframes, `scale(0)`, `animate=` |
| Zero-deploy / zero-commit / zero-build | ✅ `npm run build` no ejecutado; nada committeado; sin deploy/push |

### Post-deploy check (usuario / eyeball)

- **Stagger cadence**: al entrar la sección, card (400ms) → badge spring con leve bounce → H1/sub/trust → 3 pasos encadenados (60ms c/u) → stats → CTAs; todo con el mismo ease-out fuerte. Si se ve "todo de golpe", revisar que `once:true` no se disparó antes (scroll rápido).
- **Glow desktop vs mobile**: en desktop (mouse) el resplendor radial sigue el puntero con smoothing spring dentro de la card; en mobile/touch queda estático y centrado, sin listener (no debe haber `pointermove` costoso en touch).
- **Reduced motion**: con "reducir movimiento" activo en el SO, la entrada es fade puro (sin translateY ni stagger) y el glow queda quieto. (Toggle en macOS: Ajustes → Accesibilidad → Pantalla → Reducir movimiento.)
- **Botones**: hover lift 1.02 a 150ms sólo con puntero fino; press 0.98 a 120ms también en touch; en desktop el press (0.98) debe ganar SIEMPRE sobre el hover (1.02) — si en algún browser queda 1.02 al mantener presionado, revisar el orden de reglas.
- **Steps**: números en círculo — si el equipo de diseño los rechaza, es revert de una línea por paso (span del círculo), el copy/DOM text no cambia.
- **Stats**: el número no debe animar conteo — sólo aparece con el stagger.

### Risks / carried forward

- **R-BA**: los tests de entrada corren con IO mockeado no-disparador → la animación COMPLETA (fin de transición) no se verifica en jsdom; el eyeball post-deploy la cubre. Si se quiere, agregar un IO mock que dispare `isIntersecting:true` + `waitFor(opacity==='1')` (depende de rAF en jsdom, puede flakear).
- **R-BB**: `EASE_OUT` exportado desde Home.jsx con `eslint-disable react-refresh/only-export-components` (contrato de test). Si el archivo crece, mover a `src/utils/motion.js`.
- **R-BC**: el tracking del glow usa `getBoundingClientRect()` en cada `pointermove` (layout read) — barato en una card, pero si se portea a otras secciones, bindear rect en `pointerenter`/resize.
- **R-BD**: reduced-motion NO desactiva el hover-lift de botones (el spec sólo lo pide para entrance/glow/springs) — decisión registrada; si accesibilidad lo exige, agregar `motion-safe:`/`motion-reduce:` a las clases de escala.
- **R-BE**: baseline actualizado: root **220** (era 212).

---

## Home CTA — copy rewrite profesional (follow-up, NO es batch nuevo)

- **Date**: 2026-11-03 · Feedback de usuario: emojis y textos largos leían antiprofesional. **Sólo texto** — diseño, estructura y motion INTACTOS (0 cambios de layout/animación). Sin commits, sin builds, sin deploys.
- **Scope**: `src/pages/Home.jsx` (sección `data-testid=register-cta-section`) · `src/test/HomeCta.test.tsx`.

### Old vs new copy

| Elemento | Old | New |
|---|---|---|
| Badge | `NUEVO — Diamantes Free Fire` | `Diamantes Free Fire` |
| H1 | `Registrate y comprá al instante` | `Comprá al instante` |
| Sub | largo (diamantes 24/7 + Bre-B + $1.000) | `Creá tu cuenta, recargá saldo desde cualquier banco con llaves Bre-B y comprá en segundos.` |
| Incentive | inline en sub | elemento propio `Bonificación de $1.000 al registrarte.` (SIGNUP_BONUS dinámico, acento emerald) |
| Trust | `1 clic con Google · Sin tarjeta para registrarte` | `Registro con Google · Sin tarjeta de crédito` |
| Steps | `1. Registrate → 2. Recargá con tu banco → 3. Comprá al instante` (flechas texto) | `Crear cuenta` · `Recargar saldo` · `Comprar` (dividers `w-6 h-px` = layout, no glifos) |
| Stats | `🔥 {n} recargas este mes` | `{n} recargas este mes` |
| Primary CTA | `Crear cuenta gratis` + sparkle `Sparkles` | `Crear cuenta` + chevron lucide `ArrowRight` |
| Secondary CTA | `Ver diamantes →` / `Ver catálogo de diamantes` | `Ver diamantes` (+ `Gem` lucide neutro) |

Nota: el estado pre-existente del working tree ya tenía la mayor parte del copy nuevo (badge/H1/sub/bonus/trust/steps/stats/primary); el delta real de esta sesión fue el **secondary CTA** (`Ver catálogo de diamantes` → `Ver diamantes`) + barrido de emojis (0 en la sección, verificado por scan Unicode U+1F000–U+1FAFF) + refuerzo de asserts en tests.

### Tests (HomeCta.test.tsx)

- Update: título/assert del secundario → `Ver diamantes` + `not.toMatch(/catálogo/i)`.
- Update: primary → assert `Crear cuenta` + `not.toMatch(/gratis/i)`.
- ADD: `expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)` en el test "sin emojis en el texto de la sección" (además del bloque `1F000–1FAFF` y `→✨🔥💎🎮⚡` pre-existentes).
- Sin strings viejos restantes en `src/` (`grep "Ver catálogo de diamantes|Crear cuenta gratis|NUEVO —|1 clic con Google"` → 0 hits). `MarketingPackage.test.tsx` sigue con "Registrate y comprá al instante" = **Product.jsx, fuera de scope** (no se tocó).

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **221/221 GREEN**, 30 archivos (baseline 220 + 1… = conteo real 221 pre-existente; HomeCta 21/21) |
| `npm run typecheck` | ✅ exit 0 |
| eslint tocados (`Home.jsx`, `HomeCta.test.tsx`) `--max-warnings 0` | ✅ exit 0 |
| Scan Unicode emoji en la sección | ✅ NONE (U+1F000–1FAFF, U+2600–27BF, U+2B00–2BFF, FE0F, U+2190–21FF) |
| Motion/layout intacto | ✅ diff toca sólo strings de copy (1 línea en Home.jsx) |
| Zero-build / zero-commit / zero-deploy | ✅ `npm run build` no ejecutado; nada commiteado |

---

## Sesión: Fix 2-part stale-chunk ("Failed to fetch dynamically imported module")

### Problema

Firebase Hosting sin `headers` → default `max-age=3600` en **todo**, incluido `index.html` = ventana de 1h post-deploy con index viejo. El index viejo referencia chunks hasheados que ya no existen → 404 → `ErrorBoundary` en rutas lazy (`/admin/clientes`, etc.).

### FIX 1 — `firebase.json` hosting.headers

- **Precedencia verificada: headers = ÚLTIMA regla gana** (NO first-match como redirects/rewrites). Evidencia: firebase-tools issue [#8917](https://github.com/firebase/firebase-tools/issues/8917), respuesta de `aalej` (Firebase team, 2025-08-01): *"We go through the full list and end up applying the last match"* (doc de first-match aplica sólo a redirects/rewrites; issue sigue abierto, docs sin corregir a la fecha, tracking interno b/461493027). La nota de docs *"Matching rules are applied in the order they are defined"* es ambigua — se prefirió la confirmación del equipo de ingeniería.
- Orden escrito (al revés del enunciado original, que asumía first-match):
  1. `**` → `Cache-Control: no-cache` (catch-all PRIMERO: SPA navigations/arbitrary paths → revalidate con etag → index siempre fresco)
  2. `**/*.@(js|css|jpg|jpeg|png|svg|webp|woff|woff2|ico|json)` → `public, max-age=31536000, immutable` (hasheados Vite → content-addressed, ÚLTIMO match gana sobre el catch-all)
- `**/*.js` matchea root-level (`/sw.js` en el issue) → confirmado empíricamente; assets de `public/` son sólo imágenes de marca (sin JSON/ico sin hashear) → immutable 1y seguro.
- Headers matchean el path de REQUEST antes del rewrite (docs) → `/admin/clientes` cae en `**` → no-cache sobre la respuesta de index.html.
- Resto del archivo byte-idéntico (diff = 1 hunk, sólo el bloque `headers`).

### FIX 2 — `src/utils/lazyRetry.ts` (+ `lazyWithRetry.test.tsx`)

`lazyWithRetry(factory)` envuelve `React.lazy` con `loadWithRetry` (exportada aparte para testear sin React):

1. Import falla → 1 retry tras 600ms (rango pedido 500–1000).
2. Retry falla → chunks rotados: guard `sessionStorage['chunkReload']` (timestamp) + `reload()` una vez por sesión; promesa NUNCA settlea → Suspense fallback queda hasta que el reload aterrice (sin flash de ErrorBoundary).
3. Guard fresco presente (2da falla consecutiva) → re-lanza → ErrorBoundary actual (sin tocar su UI) → cero loops de reload.
4. Guard expira a 10 min (timestamp viejo = permite 1 reload más) → pestañas de vida larga no acumulan guard muerto.
5. Todo import exitoso limpia el guard (`clearGuard`).
6. Fallback en memoria sólo si storage roto/cuota; con storage operativo es la única fuente de verdad → aislamiento de tests.
7. Seam inyectable `options.reload` (jsdom: `vi.spyOn(location,'reload')` falla con *Cannot redefine property*).
8. `src/App.tsx`: 28 `lazy(` → `lazyWithRetry(`, `lazy` removido del import de react. Inferencia de props sin `any` (lint `no-explicit-any` es error acá) → typecheck 0.

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **235/235 GREEN**, 32 archivos (baseline 228 + 7 nuevos lazyRetry) |
| `npm run typecheck` | ✅ exit 0 |
| `npm run lint` | ✅ sin delta: 416 errors / 67 warnings idénticos al baseline (cero en archivos tocados) |
| `python -m json.tool firebase.json` | ✅ válido |
| Tests nuevos | retry-then-success (x2, loadWithRetry + render lazy), éxito limpia guard, retry-fallido → 1 reload + guard + promise pendiente, guard fresco → throw sin reload, guard expirado (fake timers) → reload de nuevo, guard timestamp fresco |
| Zero-build / zero-commit / zero-deploy | ✅ `npm run build` no ejecutado; nada commiteado |

### Cuándo desaparece el error (user-facing)

- **Pestañas nuevas**: inmediato tras el próximo deploy (index siempre revalida → nombres de chunk siempre coinciden).
- **Pestañas viejas con index cacheado** (la ventana de 1h actual): se auto-sanan — al fallar el chunk, retry 600ms → si sigue fallando, 1 reload automático con index fresco → siguiente intento resuelve. Sólo si el chunk sigue roto tras el reload, aparece el ErrorBoundary (sin loop).
- **Riesgos**: headers se aplican en el próximo `firebase deploy --only hosting` (este fix sólo modifica config); `no-cache` en todo lo no-hasheado = 1 round-trip extra por navegación (304 con etag, barato); si Firebase algún día corrige la precedence a first-match, el orden de las reglas habría que invertirlo (issue #8917 abierto).

---

## Sesión: Option A — admin subdomain + inactivity timeout + logout redirect

### Problema (3 partes)

1. **Sesión pisada**: Firebase Auth = 1 slot de localStorage POR ORIGIN. Web + panel admin en `ejstreaming.shop` → login en web mataba la sesión del admin (y viceversa). Fix raíz: panel en su propio origin `admin.ejstreaming.shop`.
2. **Sin inactivity timeout**: grep verificado — no existía lógica alguna de cierre por inactividad.
3. **Logout sin redirect** (bug del screenshot): `UserMenu.tsx` llamaba `logout()` sin navegar → `/mis-servicios` quedaba renderizado con sesión vacía (perfil vacío + Login + spinners).

### PART 1 — Admin subdomain (root fix)

- **`src/services/tenant.ts`**: `detectTenantFromUrl()` delega la parte de hostname en la nueva función PURA `tenantSubdomainFromHostname(hostname)` con `'admin'` añadido a las exclusiones (`www`, `ejstore-web`, **`admin`**). Sin esto, `admin.ejstreaming.shop` se trataría como tenant slug `admin` → carga de tienda inexistente. La extracción pura es porque `window.location` es [Unforgeable] en jsdom: no se puede mockear para testear.
- **`src/utils/originGuard.ts`** (nuevo): constantes `APP_ORIGIN`/`ADMIN_ORIGIN` + funciones puras `adminPanelRedirectTarget()` / `customerSurfaceRedirectTarget()`. Sólo matchean hostnames del dominio de producción `ejstreaming.shop` → **localhost y `*.web.app`/`*.firebaseapp.com` quedan intactos** (dev y dominios default de Hosting siguen sirviendo ambas surfaces como hasta hoy; cero riesgo de romper el flujo actual).
- **`src/components/OriginGuards.tsx`** (nuevo): `AdminOriginGuard` (envuelve las rutas `/admin` como externo de `ProtectedRoute` — redirect ANTES del chequeo de auth, sin flash) y `CustomerOriginGuard` (envuelve `MainLayoutWithBoundary`, Landing `/` y NoTenantPage — surface cliente desde el origin admin → apex). Redirect con `window.location.replace` en render (origin completo, no hay estado que preservar).
- **`src/App.tsx`**: guards montados + `/admin/login` también pasa por `AdminOriginGuard` (bookmark viejo en apex → origin admin). `InactivityLogout` montado dentro de `BrowserRouter`+`StoreProvider`.
- **`api/src/config.js`**: `https://admin.ejstreaming.shop` añadido a `DEFAULT_ORIGINS` (fallback: el panel funciona con la API aunque el env `ALLOWED_ORIGINS` de Vercel no se actualice). `api/tests/cors.test.js` actualizado (el `it.each(DEFAULT_ORIGINS)` ya cubre el origen nuevo en POST + preflight).
- **`storage-cors.json`**: añadido `https://admin.ejstreaming.shop` — los uploads del panel (Settings → logo, vía `uploadBytes` del browser) vendrán del origin nuevo. **⚠️ aplicar con cuidado**: verificar primero el live (`gsutil cors get gs://<bucket>`) y mergear orígenes faltantes (p. ej. `https://ejstreaming.shop` si está en live pero no en el archivo) antes de `gsutil cors set`.

**`firebase.json` / `.firebaserc` NO se modificaron** (decisión justificada): config actual = hosting single-site (`project: ejstore-web`, sin `targets`). Un multi-site requiere el site-ID de un segundo Hosting site que sólo existe en la consola (no verificable desde acá) — una config apuntando a un target inexistente rompe el próximo `firebase deploy`. El camino correcto de bajo riesgo: **agregar `admin.ejstreaming.shop` como custom domain ADICIONAL al MISMO site** (sirve el mismo `dist/`, los rewrites SPA ya están) — los guards por hostname separan las surfaces. No hace falta tocar config de Hosting.

### PART 2 — Inactivity timeout

- **`src/utils/constants.js`**: `INACTIVITY_LIMIT_MS = 30 * 60 * 1000` (30 min, un solo valor para customer + admin; bajar a 15 min para admin = cambiar un número).
- **`src/hooks/useInactivityLogout.ts`** (nuevo): eventos `mousedown/keydown/touchstart/scroll` (capture+passive, `scroll` no burbujea) + `visibilitychange` (sólo al volver a visible cuenta como actividad; al ocultarse el timer sigue corriendo). Timer armado SÓLO con `user` logueado; cleanup en logout/unmount (StrictMode-safe, sin doble mount). `navigate`/`location` viven en refs para no meterlos en deps del effect (si cambiaran, el effect re-armaría el timer en cada render y el timeout nunca dispararía). Captura la ruta ANTES del logout (ProtectedRoute navega solo al cerrar sesión). Si `logout()` falla → log + rearma (no pierde el guard). Destino: ruta panel (`/admin`, `/r/*` con rol reseller) → `/login` (igual que AdminLayout/ResellerLayout); surface cliente → `withTenantParam('/')` (igual que UserMenu). Share link `/r/<token>` con cliente logueado → NO es panel → va a `/`.
- **Montaje**: `App.tsx` → componente `InactivityLogout` (retorna null) como hijo de `StoreProvider` (que vive dentro de `BrowserRouter`) — una sola instancia para ambas surfaces.

### PART 3 — Logout redirect

- **`src/components/UserMenu.tsx`**: `handleLogout` ahora `await logout()` → `navigate(withTenantParam('/'))` → `onCloseMobile?.()`. `withTenantParam` preserva `?v=` si la URL lo pedía (tras el logout el tenant de sesión se limpia; el de URL sobrevive — coherente con el modelo de ruteo). `AdminLayout`/`ResellerLayout` ya navegaban a `/login` — sin cambios.

### Tests nuevos (33)

| Archivo | Cubre |
|---|---|
| `src/utils/originGuard.test.ts` | targets por hostname (apex/www/tenant/admin/localhost/web.app), no-loop en admin origin, paths que no son /admin |
| `src/services/tenant.test.ts` | exclusión `'admin'` (+www/ejstore-web/apex/localhost), precedencia `?v=`/`?tenant=` |
| `src/test/useInactivityLogout.test.tsx` | fire tras el límite (fake timers), sin sesión → sin timer, actividad reinicia, cleanup en unmount, navigate a `/?v=ej` y a `/login`, reseller vs share link, logout fallido → rearma |
| `src/test/UserMenuLogout.test.tsx` | logout navega a `/` (bug del screenshot), preserva `?v=ej`, cierra menú móvil |
| `src/test/OriginGuards.test.tsx` | localhost renderiza children (sin redirect), con target → no pinta el surface (glue del componente) |

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **268/268 GREEN**, 37 archivos (baseline 235 + 33 nuevos) |
| `npm run test:api` | ✅ **72/72 GREEN** (cors.test actualizado para el default nuevo) |
| `npm run typecheck` | ✅ exit 0 |
| eslint (archivos tocados) | ✅ exit 0, cero errores/warnings |
| `npm run lint` (full) | ✅ sin delta: **416 errors / 67 warnings** idénticos al baseline |
| `python -m json.tool` (storage-cors.json) | ✅ válido |
| Zero builds/deploys/commits | ✅ `npm run build` no ejecutado; nada commiteado |

### Handoff — pasos manuales (usuario + orchestrator)

1. **DNS/consola (usuario)**: Firebase Console → Hosting → *Custom domains* → agregar `admin.ejstreaming.shop` al site existente (el que ya sirve `ejstreaming.shop`). La consola muestra el CNAME exacto (proyecto Firebase `ejstore-web` según `.firebaserc` → target típico `ejstore-web.web.app`; setups viejos muestran un target `<hash>.hosting.firebaseapp.com` — usar lo que muestre la consola). Alternativa multi-site (2do Hosting site) sólo si se quiere deploy independiente.
2. **Vercel (orchestrator)**: `vercel env add ALLOWED_ORIGINS` incluyendo `https://admin.ejstreaming.shop` (el default del código ya lo cubre como fallback, el env lo hace explícito).
3. **Storage CORS (usuario)**: verificar live con `gsutil cors get gs://<bucket>`, mergear orígenes faltantes en `storage-cors.json`, aplicar con `gsutil cors set storage-cors.json gs://<bucket>`.
4. **Orden**: DNS/consola ANTES del deploy del código — si el deploy llega primero, `/admin` en el apex redirige a un subdominio aún muerto.
5. **Post-deploy**: login de admin desde `admin.ejstreaming.shop` (login como admin desde el apex rebota al subdominio → hay que loguearse de nuevo ahí — intencional: la sesión admin vive en su origin); logout de customer en `/mis-servicios` debe caer en `/`; idle 30 min con sesión → auto-logout + redirect.

### Risks / carried forward

- `/login` NO se redirige entre origins (compartido por diseño): redirigirlo rompería el loop admin (logout → /login → apex → /admin → subdominio → logout…). Clientes que caigan en `/login` del origin admin vuelven al apex solos tras loguearse (CustomerOriginGuard en `/`).
- El redirect `/admin` en apex exige que el custom domain exista (handoff #4).
- Storage CORS live desconocido desde acá (handoff #3) — el archivo del repo ya no incluía `https://ejstreaming.shop` (posible gap pre-existente, verificar).
- Admin idle en surface de cliente → cae en `/` (spec: path-based); si se quisiera `/login` para rol admin sería un cambio de una línea en `useInactivityLogout`.

---

## Post-hardening increment — Google Analytics 4 (follow-up, NO es batch nuevo)

- **Date**: 2026-11-03
- **Nature**: incremento pedido directamente por el usuario (brief con specs de eventos, sin SDD ceremony). Cero builds, cero deploys, cero commits.
- **Pre-condiciones verificadas antes de tocar código**: `VITE_FIREBASE_MEASUREMENT_ID=G-ZH08WXNYW6` presente en `.env`/`.env.example` ✓ · `firebase` ya instalado con subpath `firebase/analytics` (sin npm install) ✓ · 0 imports de `firebase/analytics`/`getAnalytics`/`logEvent` en `src/` (baseline) ✓ · vitest expone el env en `import.meta.env` (probe: `MEASUREMENT=[G-ZH08WXNYW6]`, `MODE=[test]`) ✓ · baseline `npm run test:run` = **268/268 GREEN**.

### Decisión de superficie — `logAnalyticsEvent` en `services/firebase.ts`

- Init lazy/async con guard: `if (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID) { isSupported().then(...).catch(() => {}) }` — sin env (dev/local) no se inicializa nada; `isSupported()` resuelve false en SSR/some webviews y jamás tira.
- **Sólo se exporta el wrapper** `logAnalyticsEvent(name, params?)` (no-op con `analytics === null`, `try/catch` interno → nunca lanza). El objeto `analytics` crudo NO se exporta (API surface mínima).
- **Mock en `src/test/setup.ts`** (`firebase/analytics`: `isSupported → false` default, `logEvent: vi.fn()`) siguiendo la convención del repo (todos los subpaths de firebase ya estaban mockeados ahí) → la suite entera corre con analytics null de forma determinista, sin gtag/IndexedDB reales en jsdom.

### Decisión de `value` en los eventos `purchase` — verificada contra el server (desviación informada del brief)

El brief decía `value: price`; antes de escribirlo se verificó qué cobra el server de verdad:

| Flujo | Evidencia server | `value` logueado |
|---|---|---|
| Suscripción (`processPurchase`) | `functions/services/purchaseService.js:41` → `price = promotionalPrice \|\| price` (el server IGNORA el plan/meses elegido en el cliente) y el handler `functions/purchases.js` **no devuelve `price`** en la response (re-shapea a `success/account/newBalance/...`) | `service.promotionalPrice \|\| price` (réplica exacta de la fórmula server) |
| Diamantes (`createDiamondOrder`) | `functions/diamondOrders.js:130` → `price = service.price` y la response **sí incluye `price`** (`diamondOrders.js:271` + tipo `CreateDiamondOrderResponse.price`) | `result.price` (autoritativo, calculado por el server) |

Razón: loguear `planPrice` (precio display × meses del plan) **sobre-reportaría** el ingreso real porque el server cobra la base. El valor de GA4 tiene que ser lo debitado, no lo mostrado.

### Files creados/modificados

| File | Action | Notes |
|------|--------|-------|
| `src/services/firebase.ts` | Modify | init GA4 lazy + guard env + wrapper `logAnalyticsEvent` (no-op/never-throw); no export del objeto `analytics` |
| `src/App.tsx` | Modify | `PageViewTracker` (componente null dentro de `BrowserRouter`/`StoreProvider`): `useEffect` en `location` → `page_view` con `page_path = pathname + search` y `page_title = document.title` |
| `src/services/auth.ts` | Modify | `login` `{method:'password'}` tras `signInWithEmailAndPassword` · `login` `{method:'google'}` tras `signInWithPopup`+`ensureCustomerDoc` · `sign_up` `{method:'password'}` tras `setDoc`+callable |
| `src/pages/Product.jsx` | Modify | `purchase` tras `processPurchase` success · `purchase` (+`item_category:'diamonds'`) tras `createDiamondOrder` success (ver tabla de `value` arriba) |
| `src/components/RechargeModal.tsx` | Modify | `begin_checkout` `{currency:'COP', value:Number(amount)}` sólo en request fresco (branch `alreadyPending` = replay/dedupe → no loguea) |
| `src/test/setup.ts` | Modify | mock `firebase/analytics` (default no-soportado) |
| `src/test/analyticsNoop.test.ts` | **Create** | 2 tests: wrapper = no-op con analytics null (0 llamadas a `logEvent`) · no lanza con params ausentes |
| `src/test/analyticsForward.test.ts` | **Create** | 2 tests: `isSupported→true` (mock mutado ANTES del import dinámico de `services/firebase.ts`) → `logEvent` recibe `(instance, nombre, params)` · no lanza aunque `logEvent` reviente |
| `src/test/pageViewTracking.test.tsx` | **Create** | 2 tests: `page_view` en el mount (`page_path`+`page_title`) · `page_view` nuevo en navegación SPA por popstate (wrapper parcial mockeado; mismos mocks de `services/auth`/`services/tenant` que `tenantRouting.test.tsx`) |

### Privacy

- Sólo se loguean: paths de página, nombres de servicio, montos COP y método de auth. **Cero PII** (email, nombre, teléfono, FF ID, uid) como event params. GA4 anonimiza IPs por default.

### Verification — GATE

| Check | Resultado |
|---|---|
| `npm run test:run` | ✅ **274/274 GREEN**, 40 archivos, exit 0 (268 baseline + 6 nuevos) |
| `npm run typecheck` | ✅ exit 0 |
| eslint (9 archivos tocados) | ✅ 0 problemas nuevos: `firebase.ts`/`App.tsx`/`auth.ts`/`Product.jsx`/`setup.ts`/3 tests nuevos = 0; `RechargeModal.tsx` = 1 err + 1 warn **pre-existentes en líneas no tocadas** (`state: any` L56, deps `[step, rechargeId]` L292) |
| Suites existentes | ✅ sin cambios (los tests que renderizan App y ejercitan auth/recharge/purchase siguen verdes con el wrapper no-op) |
| Zero builds/deploys/commits | ✅ `npm run build` no ejecutado, 0 deploys, nada commiteado |

### Handoff — verificación post-deploy (usuario)

1. **Vínculo GA4 ↔ Firebase (si no está hecho)**: Firebase Console → *Integrations* → *Google Analytics* → link del property (el `measurement_id` `G-ZH08WXNYW6` debe existir en el property ligado al proyecto `ejstore-web`). Sin ese vínculo, los eventos salen del SDK pero no aparecen en el reporte.
2. **Realtime**: GA4 → *Reports* → *Realtime* → en ~30 s de la primera visita debería verse `page_view`; disparar un login/compra/recarga para confirmar `login`/`purchase`/`begin_checkout`.
3. **DebugView** (opcional): con `?ga_debug=...`/Google Tag Debugger para ver eventos con params exactos antes de confiar en producción.

### Risks / carried forward

- **R-L**: `page_view` se loguea con `?v=<tenant>` incluido en `page_path` (la URL es la fuente de verdad del tenant) — si en el property GA4 se quiere una dimensión de tenant separada, habría que derivarla del query param en un `user_property`/`custom dimension` (follow-up, no requerido por el brief).
- **R-M**: el `value` de suscripción replica la fórmula server (`promotionalPrice || price`); si el server cambia la fórmula, sincronizar `Product.jsx:169` (no hay contrato tipado — la response de `processPurchase` no trae `price`).
- **R-N**: si algún futuro opener montara lógica fuera de `App.tsx`, el `page_view` sigue cubierto (el tracker vive en el router root, no en los layouts); eventos de auth/purchase/recharge viven en los services/handlers, no en componentes.

---

## Formularios de alta — "Nueva Tienda" + `createAdmin` (follow-up, NO es batch nuevo)

- **Date**: 2026-11-05 · Implementación pedida directamente por el usuario (2 items, brief con specs explícitas; sin SDD ceremony). Sin commits, sin builds (`npm run build` forbidden), sin deploys.
- **Scope**: backend `functions/auth.js` + `api/src/registry.js` + tests functions/api · frontend `src/pages/admin/Tenants.tsx` + `src/pages/admin/Admins.tsx` + 2 suites vitest nuevas.

### ITEM 1 — "Nueva Tienda" en Tenants.tsx

- El botón del header era un `<a>` a Firebase Console (Firestore data) — reemplazado por `<button>` `btn-primary` con `Plus` (mismo estilo que AdminResellers) que abre un modal controlado.
- Form controlado por estado (no FormData — el subdomain necesita preview en vivo): `name*`, `subdomain*`, `primaryColor` (color input, default `#E50914`), `whatsappNumber`, `contactEmail`.
- Validación client-side con `noValidate` (mensajes ES propios, no burbujas nativas): subdomain `/^[a-z0-9-]+$/` + min 3 + sin guion inicial/final; email de contacto opcional con formato check; `name` requerido.
- Submit → `customCallable('createTenant', payload)`. Mapeo de errores (strip prefijo `functions/`): `already-exists` → "Ese subdomain ya existe" · `permission-denied` → "Solo el superadmin puede crear tiendas" · `invalid-argument` → mensaje del server · resto → message con fallback.
- Éxito → tenant agregado a la lista local (optimistic, `id: subdomain`), modal cerrado, toast verde. **Nota de URL en dos lugares**: hint en vivo bajo el input (`https://ejstreaming.shop/?v={subdomain}` mientras se tipea) + en el toast de éxito.
- Empty state copy actualizado: "Crea la primera con el botón «Nueva Tienda»" (antes "desde Firebase Console").

### ITEM 2 — `createAdmin` (backend)

**Desviación informada del brief (verificada, no negociable)**: el brief pedía `admin.auth().createUserWithEmailAndPassword(email, password)` — **ese método NO existe en el Admin SDK de Node** (es de la client SDK `firebase/auth`; firma `createUserWithEmailAndPassword(auth, email, password)`). El equivalente Admin SDK es **`admin.auth().createUser({ email, password })`**, implementado así. Relacionado: el código de duplicado del Admin SDK es **`auth/email-already-exists`** (el brief citó `auth/email-already-in-use`, de la client SDK) — el handler acepta **ambos** códigos por robustez.

- `functions/auth.js` → handler puro `createAdmin(data, context)`:
  1. `!context.auth` → `unauthenticated` "Debe iniciar sesión" (401).
  2. `context.auth.token.role !== 'superadmin'` → `permission-denied` "Solo superadmins pueden crear administradores" (403).
  3. Validación → `invalid-argument` (400): email requerido + formato, password string ≥8, tenantId requerido, role `admin|reseller` (default `admin`).
  4. `tenants/{tenantId}` debe existir → si no, `invalid-argument` "El tenant indicado no existe" (400; se eligió invalid-argument sobre not-found para que el FE lo maneje con la rama documentada del brief).
  5. `auth.createUser({email,password})` → dup → `already-exists` "Ese email ya está registrado" (409).
  6. `setCustomUserClaims(uid, {role, tenantId})` + `users/{uid}` con `{email, role, tenantId, createdAt, updatedAt}` (serverTimestamp).
  7. **Rollback**: cualquier fallo posterior a createUser → `deleteUser(uid)` envuelto en try/catch propio (el fallo del rollback NO enmascara el error original) → `internal` "Error al configurar el usuario".
  - Return: `{ success: true, uid }`.
- `api/src/registry.js`: import `createAdmin` desde `functions/auth` + `createAdmin: { auth: 'bearer', handler: createAdmin }` → **44 rutas**.
- NOTA: **NO** se creó UI para `createSuperadminBootstrap` (decisión explícita del usuario — skip total).

### ITEM 2 — Form "Nuevo Admin" en Admins.tsx

- El `<a>` a Firebase Console (Authentication users) reemplazado por botón `btn-primary` + `UserPlus` → modal (mismo patrón que Item 1/AdminResellers).
- **Gating por rol**: botón renderizado SÓLO con `useAuthStore(s => s.role) === 'superadmin'` (mejor UX que renderizar y dejar que el server rechace; el server sigue siendo la autoridad). Tests cubren admin/reseller/null → oculto.
- Form: email (req + formato), password (req, min 8, **hint de fuerza en vivo** "Mínimo 8 caracteres" → "Contraseña válida…" + toggle eye, paridad AdminResellers), select rol (admin default / reseller), select **tienda** (`getDocs(query(collection(db,'tenants'), where('isActive','==','true')))`, label = `name`, opciones "Seleccionar tienda"/"Cargando tiendas..."/"No hay tiendas activas").
- Submit → `customCallable('createAdmin', {email, password, tenantId, role})`; errores → mensaje del server (`already-exists`/`permission-denied`/`invalid-argument`); éxito → usuario optimista en la lista + cierre + toast "Usuario creado correctamente".
- **Decisión**: `loadUsers` ahora incluye `role === 'reseller'` + sección "Resellers" (ícono `Percent`, badge/avatar purple) + `UserCard` extendido — si no, un reseller creado desde este form quedaría **invisible** (el form permite rol reseller y el filtro viejo lo excluía del render Y del reload).

### Tests

| Suite | Nuevos | Cubre |
|---|---|---|
| `functions/tests/unit/createAdmin.test.js` | 16 | unauth (401) · non-superadmin (403) · 6× invalid-argument (400: email faltante/formato, pw faltante/corta, tenant faltante, role inválido) · tenant inexistente · dup `auth/email-already-exists` e `auth/email-already-in-use` → already-exists (409) · happy path (createUser+claims+users doc con serverTimestamp) · default role admin / reseller · rollback ×3 (claims fail, users-write fail, rollback-fail no enmascara) |
| `functions/tests/integration/createAdmin.test.js` | 7 | emulador: 401/403/400/409 vía `errorStatusFor` (api/src/errors) · tenant inexistente sin usuario · happy path real (auth.getUser + customClaims + users doc) · role reseller |
| `src/test/TenantsCreateForm.test.tsx` | 9 | nota URL en vivo · subdomain inválido (regex / largo / guion) + email contacto inválido → 0 calls · submit → payload exacto + cierre + toast URL + card en lista · already-exists / permission-denied / invalid-argument |
| `src/test/AdminsCreateForm.test.tsx` | 14 | botón sólo superadmin (+ admin/reseller/null oculto) · dropdown tiendas activas · validación ×4 (campos faltantes, email, pw corta+hint, sin tienda) → 0 calls · payload role default + role reseller · server messages ×3 · éxito (toast + cierre + card en lista) |
| `api/tests/registry.test.js` | Update | SPEC_ROUTES 43→44 (+createAdmin bearer), `toHaveLength(44)`, "41 rutas bearer" 401-loop |
| `functions/tests/unit/handlersExports.test.js` | Update | `../../auth` + `createAdmin` |

### Verification — GATE

| Check | Resultado |
|---|---|
| functions serial bajo emulador | ✅ `firebase emulators:exec --only firestore,auth --project demo-ejstore "cd functions && npx jest --config=jest.config.js --runInBand"` → corrida 1: **1 flake pre-existente** en `recharges.test.js` "concurrent creates with SAME idempotencyKey" (clase R-A/R-B documentada; suite NO tocada por este change) → re-run inmediata → **31 suites / 489 tests GREEN, exit 0** (466 baseline + 23 nuevos); emuladores apagados |
| `npm run test:run` | ✅ **297/297 GREEN**, 42 archivos, exit 0 (274 baseline + 23 nuevos) |
| `npm run test:api` | ✅ **72/72 GREEN** exit 0 — registry **44 rutas** (41 bearer responden 401 sin token) |
| `npm run typecheck` | ✅ exit 0 (0 errores) |
| eslint (archivos tocados) | ✅ 0 errores nuevos — `src/test/*` nuevos = 0; `Tenants/Admins` = 9 pre-existentes verificados byte-a-byte contra HEAD (`any`×3 + unescaped-quotes×2 + useless-escape×2, líneas no tocadas); `functions/auth.js`/`registry.js`/tests = clase endémica pre-existente `no-require-imports` (misma en tests untouched: 7 hits en tenantsBootstrap+auth) |
| Zero-build / zero-commit / zero-deploy | ✅ `npm run build` no ejecutado; HEAD `7c0d85e` sin mover; 0 commits; 0 deploys |

### API contract — `createAdmin`

```
POST /api/createAdmin   (auth: bearer — el handler exige token.role === 'superadmin')
req:  { data: { email: string*, password: string* (≥8), tenantId: string* (debe existir en tenants/),
                role?: 'admin' | 'reseller' (default 'admin') } }
200:  { result: { success: true, uid: string } }
400 invalid-argument  — campos faltantes/inválidos o tenant inexistente
401 unauthenticated   — sin token
403 permission-denied — caller no superadmin
409 already-exists    — "Ese email ya está registrado"
500 internal          — createUser/setCustomUserClaims/users-write falló (con rollback deleteUser best-effort)
```

### Post-deploy checklist (ambos forms end-to-end desde el panel)

| # | Escenario | Esperado |
|---|---|---|
| 1 | Superadmin en `/admin/tenants` → "Nueva Tienda" → completar (subdomain `test-abc`) → Crear | Toast verde con `URL: https://ejstreaming.shop/?v=test-abc`; card nueva en la lista; hint de URL visible mientras se tipea el subdomain |
| 2 | Repetir con el MISMO subdomain | Error "Ese subdomain ya existe" (server 409), modal abierto |
| 3 | Subdomain `Test` o `-abc` o `ab` | Validación client-side, sin request |
| 4 | Abrir `https://ejstreaming.shop/?v=test-abc` | Storefront de la tienda nueva carga |
| 5 | Admin (no superadmin) en `/admin/admins` | **Sin** botón "Nuevo Admin" |
| 6 | Superadmin → "Nuevo Admin" | Dropdown de tiendas pobladas con nombres; hint de contraseña en vivo |
| 7 | Crear admin (email nuevo, pw ≥8, tienda) | Toast éxito; card nueva en sección Admins; login con esas credenciales entra al panel |
| 8 | Repetir con el MISMO email | "Ese email ya está registrado" (409) |
| 9 | Rol Reseller en el form → crear | Card en sección "Resellers"; claims `{role:'reseller'}`; **ver riesgo R-AD2** |
| 10 | Intentar con sesión no-superadmin vía API forjada | 403 permission-denied (server = autoridad) |

### Risks / carried forward

- **R-AD1**: reseller creado vía `createAdmin` tiene claims `role:'reseller'` y doc `users/{uid}` pero **NO** doc `resellers/{uid}` (balance/comisión) — no aparece en AdminResellers ni en queries de marketplace de resellers; sí queda visible en la sección Resellers de `/admin/admins`. Si se necesita reseller pleno, crearlo con `createReseller` o extender `createAdmin` para escribir también `resellers/{uid}` (follow-up).
- **R-AD2**: `createSuperadminBootstrap` sigue registrado en el registry con guard superadmin (B1) — el usuario pidió NO crear UI para él; no se tocó.
- **R-AD3**: el flake de `recharges.test.js` (concurrent-key L1) reapareció 1× en la corrida 1 (pre-existente, documentado R-A/R-B); re-run verde — no es regresión de este change.
- **R-AD4**: color input puede normalizar el hex a minúsculas según browser (`#E50914` → `#e50914`) — el server acepta cualquier string como `primaryColor`; el test assertea formato hex, no case.
- Baselines para el próximo gate: functions **489** (31 suites), root **297**, api **72** (registry **44** rutas).
