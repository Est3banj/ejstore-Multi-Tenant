#!/usr/bin/env node
// T7.3 — Local API server, credential-free: runs the exact Vercel entry
// (api/index.js = createApp()) over plain node http. Spec operations allows
// "vercel dev (or the Express entry directly)" — `vercel dev` needs
// `vercel login` + `vercel link` (see docs/local-dev.md); this script does not.
//
// Env precedence (set-if-unset, first wins): process env > .env.local (root,
// layout D16) > functions/.env (legacy local store — precedent of the old
// functions emulator, gitignored, never shipped: .vercelignore) > emulator defaults.
// .env.local/functions .env are local-only files: nothing secret is hardcoded here.

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2];
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

const root = path.join(__dirname, '..');
loadEnvFile(path.join(root, '.env.local'));
loadEnvFile(path.join(root, 'functions', '.env'));

// D16 emulator defaults — without these the admin init would demand
// FIREBASE_SERVICE_ACCOUNT (fail-fast by design, D5).
process.env.FIRESTORE_EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST || 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST =
  process.env.FIREBASE_AUTH_EMULATOR_HOST || 'localhost:9099';
process.env.GOOGLE_CLOUD_PROJECT = process.env.GOOGLE_CLOUD_PROJECT || 'ejstore-web';
// Local sin credenciales GCP → monitoring no-op, mismo comportamiento que en
// Vercel (VERCEL=1, D10). Set-if-unset: un `SKIP_GCP_MONITORING=0` explícito lo respeta.
process.env.SKIP_GCP_MONITORING = process.env.SKIP_GCP_MONITORING || '1';

const app = require(path.join(root, 'api', 'index.js')); // fail-fast init + createApp()
const port = Number(process.env.PORT || 3001);

http.createServer(app).listen(port, () => {
  console.log(`[dev-api] API local: http://localhost:${port}/api/health`);
  console.log(`[dev-api] project=${process.env.GOOGLE_CLOUD_PROJECT} firestore=${process.env.FIRESTORE_EMULATOR_HOST}`);
  console.log('[dev-api] corré los emuladores aparte: firebase emulators:start --only firestore,auth --project=ejstore-web');
});
