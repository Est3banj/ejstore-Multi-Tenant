# Pre-flight: Service Account + TTL Policies (T7.1 / T7.2)

Manual console steps — **no GCP/Vercel credentials on the dev machine** (verificado: `vercel whoami` → no credentials; sin `gcloud`), por lo que este checklist ES el entregable de T7.1/T7.2. Ejecutarlo es requisito del pre-flight de B8 (design §7, `spec:operations#cutover-sequence-with-explicit-gates` step 1). Ningún recurso GCP fue creado por la migración.

---

## T7.1 — Service Account mínima (least privilege) + env vars Vercel

**Refs**: design:D11 · `spec:security#least-privilege-service-account` · `spec:config-secrets#service-account-key-from-environment`

### 1. Crear la SA (GCP Console → IAM & Admin → Service Accounts → proyecto `ejstore-web`)

- ID sugerido: `vercel-api` (SA dedicada — NO reusar la SA default del SDK ni una con editor)
- **Roles: exactamente estos 3** (privilege review del spec):

| # | Rol | Nombre en consola | Por qué |
|---|-----|-------------------|---------|
| 1 | `roles/firebaseauth.admin` | Firebase Authentication Admin | `verifyIdToken`, custom claims (roles), Auth users (OTP `emailVerified`) |
| 2 | `roles/datastore.user` | Cloud Datastore User | Firestore read/write (todas las colecciones de la app) |
| 3 | `roles/secretmanager.secretAccessor` | Secret Manager Secret Accessor | SMTP/IMAP por tenant (`smtp-*`, `imap-*`) — D11: cero migración de secretos |

- NO agregar: Owner, Editor, `roles/firebase.admin` u otros roles project-wide.
- **Acceptance**: `gcloud iam service-accounts get-iam-policy <sa-email>` (o consola → Permissions) muestra SOLO los 3 bindings anteriores.

### 2. Key + env Vercel

1. SA → Keys → Add key → Create new key → **JSON** → descargar (una sola copia local).
2. Vercel Dashboard → proyecto → Settings → Environment Variables (Production **y** Preview):

| Var | Valor | Notas |
|-----|-------|-------|
| `FIREBASE_SERVICE_ACCOUNT` | JSON crudo completo del key (una línea) | Patrón StreamControl; fail-fast en import si falta (D5) |
| `GOOGLE_CLOUD_PROJECT` | `ejstore-web` | Obligatoria — también es defense-in-depth de `secretManager.js` (ver §3) |
| `TELEGRAM_BOT_TOKEN` | valor real del bot | Env-first (D11); sale de tu `functions/.env` local — **nunca** al repo |
| `TELEGRAM_BOT_USERNAME` | `@<bot>` | |
| `TELEGRAM_WEBHOOK_SECRET` | valor aleatorio fuerte (≥32 chars) | Mismo valor en `setWebhook --secret_token` (Gate C) |
| `SKIP_GCP_MONITORING` | `1` | Monitoring no-op (D10) |
| `ALLOWED_ORIGINS` | csv de origins extra | Solo si hay custom domain; los defaults ya cubren `ejstore-web.web.app` / `.firebaseapp.com` (D13) |

- **Acceptance**: un deploy de smoke lee todas las vars (Gate A siguiente); ninguna key/quota fuera de estas 3.

### 3. Drill de rotación (acceptance del spec)

1. SA → Keys → Add new key (JSON) → descargar.
2. Vercel → actualizar `FIREBASE_SERVICE_ACCOUNT` con el JSON nuevo.
3. Redeploy (o redeploy del último deployment).
4. Smoke: `GET /api/health` → 200 y una operación autenticada.
5. **Borrar la key vieja** en IAM. Cero cambios de código (env swap + redeploy).

### 4. Regression guard del bug `secretManager.js:21`

```bash
cd functions && npx jest --config=jest.config.js --testPathPattern=secretManager
```

Corre **sin** `GOOGLE_CLOUD_PROJECT` (borra el env) y asserta que el secret path resuelve
`projects/ejstore-web/...`. Si alguien reintroduce el default viejo (`ejstore-multi-tenant`),
el test falla. Ver `functions/tests/unit/services/secretManager.test.js`.

---

## T7.2 — TTL policies (Firestore Console → proyecto `ejstore-web` → Tabla TTL → Add policy)

**Refs**: design:D6, D7, D9, design §7/§9 · `spec:non-functional#no-data-migration` (limpieza, cero migración)

Los 4 nombres de campo están **verbatim en el código** (grep verificado):

| # | Collection | Campo (Timestamp) | Escrito en | TTL | Estado |
|---|------------|-------------------|------------|-----|--------|
| 1 | `rate_limits` | `expiresAt` | `functions/services/rateLimiter.js:109` (`now + windowMs*2`) | ventana sliding ×2 | **Requerida (T7.2)** |
| 2 | `idempotency` | `expiresAt` | `functions/services/idempotencyService.js:29,55` (24 h) | 24 h | **Requerida (T7.2)** |
| 3 | `telegram_webhook_replay` | `expiresAt` | `functions/telegram.js:136` (24 h) | 24 h | **Requerida (T7.2)** |
| 4 | `otpVerifications` | `expiresAt` | `functions/otp.js:79` (10 min) | 10 min | Recomendada (limpieza de docs huérfanos; no requerida por tasks.md) |

Notas:

- **La corrección NO depende de estas policies** (design §9): rate-limit/idempotency/replay ya filtran read-side (`expiresAt < now` → tratado como ausente). Las policies solo evitan acumulación de docs huérfanos. Se configuran **antes del cutover** porque después no hay ventana de calma.
- Todos los campos son `admin.firestore.Timestamp.fromMillis(...)` (requisito de Firestore TTL: **Timestamp**, no string/number). Los otros `expiresAt` del repo (link tokens de telegram con `Date.now()` numérico, `public_links`) NO son candidatos TTL.
- **Validation (acceptance)**: crear un doc de prueba en cada colección con `expiresAt` en el pasado → la política lo marca/borra dentro de la ventana del sweep de Firestore (el TTL sweep de Google corre periódicamente — hasta ~24 h; no es bug si no desaparece al instante). Borrar el doc de prueba si la política aún no lo hizo.
- Verificación post-crear: las 4 policies visibles en consola apuntando a `projectId = ejstore-web` (NO a `demo-*`).

---

**Estado**: checklist completo · ejecución manual pendiente de acceso a consola (bloqueante solo para B8 pre-flight T8.1, no para B7).
