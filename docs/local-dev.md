# Local Dev — API en Vercel (post-migración) · T7.3 / design D16

Cómo correr la API localmente contra los emuladores de Firebase **sin credenciales
GCP**. Dos caminos: (A) validado hoy sin credenciales, (B) el flujo `vercel dev`
del design D16 — requiere `vercel login` + `vercel link`.

---

## A. Camino sin credenciales (validado en B7 — éste es el default)

```bash
# 1. Emuladores (Auth + Firestore, proyecto ejstore-web — mismo project id que .env.local)
firebase emulators:start --only firestore,auth --project=ejstore-web
#    o con datos de prueba ya sembrados: bash scripts/emulators.sh

# 2. API local (entry real de Vercel, api/index.js, sobre node http)
npm run dev:api
#    → http://localhost:3001/api/health  (scripts/dev-api.cjs)
#    Carga env: .env.local → functions/.env (fallback local, gitignored) → defaults emulador.

# 3. (Opcional) Frontend
npm run dev            # vite en :3000
```

- `npm run dev:api` **no necesita Vercel ni GCP**: la rama emulador de la init
  (`FIRESTORE_EMULATOR_HOST`/`FIREBASE_AUTH_EMULATOR_HOST`) arranca sin
  `FIREBASE_SERVICE_ACCOUNT` (fail-fast D5) y `SKIP_GCP_MONITORING` defaultea a `1`
  (igual que `VERCEL=1` en producción, D10).
- **CORS**: el allowlist de dev incluye `http://localhost:5173` y `http://localhost:3001`
  (D13). Vite corre en **:3000** → agregá `ALLOWED_ORIGINS=http://localhost:3000` a
  `.env.local` si vas a consumir la API desde el front en puertos separados.
- `VITE_API_URL` queda **unset** en local → `customCallable` usa same-origin `/api`
  (D12). Con el camino (A) en puertos separados eso solo aplica al flujo `vercel dev`
  (B), donde front y API comparten origin.

**Evidencia de validación (B7, T7.3)** — happy path end-to-end contra `dev:api` +
emuladores, cero credenciales GCP:

| Paso | Resultado |
|---|---|
| `GET /api/health` | 200 `{status:"ok"}` |
| register (Auth emulator, `accounts:signUp`) | uid + idToken |
| `POST /api/getUserRole` (Bearer) | 200 `{role:null, tenantId:null, permissions:[]}` (usuario fresh) |
| `POST /api/processPurchase` (Bearer, servicio sembrado) | 200 `{success:true, purchaseId, newBalance:42000}` + doc `purchases/{id}` en el emulador |

---

## B. `vercel dev` (flujo del design D16 — requiere credenciales)

La máquina de desarrollo necesita acceso a la cuenta:

```bash
vercel login                                    # 1. sesión (una vez)
vercel link --yes --project ejstore-web         # 2. linkea el directorio al proyecto
npm run dev:api:vercel                          # 3. vercel dev (alias nuevo)
```

- `vercel dev` lee `.env.local` del root (layout abajo) y lo inyecta al function;
  sin `FIREBASE_SERVICE_ACCOUNT` toma la rama emulador.
- Mismo origin para SPA + API → `VITE_API_URL` unset → `/api` same-origin (D16).
- **Estado**: `vercel whoami` falla en esta máquina (sin credenciales) → este camino
  NO está verificado todavía; repetir el smoke de la tabla de arriba contra
  `vercel dev` es parte del pre-flight de B8 (T8.1). El camino (A) usa el mismo
  `api/index.js`, así que el riesgo residual es solo del tooling de Vercel.

---

## `.env.local` (root — gitignored, ya creado)

Ver comentarios en `.env.local`. Resumen:

```
FIRESTORE_EMULATOR_HOST=localhost:8080
FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
GOOGLE_CLOUD_PROJECT=ejstore-web
TELEGRAM_BOT_TOKEN=          # copiar de functions/.env sólo si querés telegram local
TELEGRAM_BOT_USERNAME=
TELEGRAM_WEBHOOK_SECRET=devsecret
# VITE_FIREBASE_* viven en .env (config pública)
# VITE_API_URL: unset en local (same-origin /api)
# ALLOWED_ORIGINS=http://localhost:3000  (solo si front y API en puertos separados)
```

Precedencia en `scripts/dev-api.cjs`: env real > `.env.local` > `functions/.env`
(legacy local del emulator de functions — nunca se sube) > defaults emulador.

---

## Qué es DISTINTO local (esperado, no bugs) — spec `operations#local-dev-flow`

1. **No hay emulador de functions ni `firebase serve` de functions**: los callables
   ya no son Cloud Functions — se sirven por el API node (`dev:api` / `vercel dev`).
2. **SMTP/IMAP por tenant no existen local** (viven en GCP Secret Manager, sin key):
   `sendTestEmail`, `extraerCodigo`, `checkRechargePayment` fallan con
   **failed-precondition** claro. El resto de la API sigue funcionando. El email del
   flujo OTP se mockea en tests (Frontera D16).
3. **Telegram link flow necesita tunnel público** (`ngrok` o `cloudflared`) para
   probar `setWebhook` contra un webhook local — limitación conocida, no bug.
4. **Monitoring: no-op** (`SKIP_GCP_MONITORING=1` default en `dev:api`).
5. **`functions/.env`** (bot token local) lo carga `dev:api` como fallback; no lo
   copies a ningún archivo commiteable — ni a `.env.local` si vas a compartir repo.

## Comandos de test locales

```bash
npm run test:api                      # contract tests (sin emuladores)
npm --prefix functions run test:unit  # unit (sin emuladores)
npm run test:run                      # front (vitest)
npm --prefix functions run test:all   # todo functions — REQUIERE emuladores:
firebase emulators:exec --only firestore,auth --project demo-ejstore \
  "cd functions && npx jest --config=jest.config.js --runInBand"
```
