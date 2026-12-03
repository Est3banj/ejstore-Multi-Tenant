const { createReader, assertReadRequest, PROJECT, PROJECT_URL } = require('./legacy-link-reader.cjs');

const errorCode = code => Object.assign(new Error(code), { auditCode: code });

function firebaseToolsRoot(executable) {
  const { realpathSync } = require('node:fs');
  const path = require('node:path');
  // Official bin is firebase-tools/lib/bin/firebase.js (two levels to package).
  return path.resolve(path.dirname(realpathSync(executable)), '../..');
}

// Imported only AFTER CLI consent/target validation. Official cached CLI session,
// never application config, ADC, env tokens, service account files or new login.
function cliSession() {
  const { execFileSync } = require('node:child_process');
  const path = require('node:path');
  if (['FIREBASE_TOKEN_URL', 'FIREBASE_GOOGLE_URL', 'FIREBASE_CLIENT_ID', 'FIREBASE_CLIENT_SECRET',
    'NODE_TLS_REJECT_UNAUTHORIZED', 'NODE_EXTRA_CA_CERTS', 'NODE_USE_ENV_PROXY'].some(k => process.env[k])) {
    throw errorCode('UNSUPPORTED_AUTH_ENVIRONMENT');
  }
  const executable = execFileSync('/usr/bin/which', ['firebase'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const root = firebaseToolsRoot(executable);
  if (require(path.join(root, 'package.json')).name !== 'firebase-tools') throw errorCode('FIREBASE_CLI_UNAVAILABLE');
  const { logger } = require(path.join(root, 'lib/logger.js'));
  logger.silent = true; // No debug file or console transports are configured.
  const auth = require(path.join(root, 'lib/auth.js'));
  const account = auth.getProjectDefaultAccount(path.resolve(__dirname, '../..'));
  return cachedSession(auth, account);
}

function cachedSession(auth, account) {
  if (!account?.tokens) throw errorCode('CLI_SESSION_MISSING');
  let access = account.tokens.access_token;
  return {
    async token() {
      if (typeof access !== 'string' || !access || access === account.tokens.refresh_token) return this.refresh();
      return access;
    },
    async refresh() {
      const refresh = account.tokens.refresh_token;
      if (typeof refresh !== 'string' || !refresh) throw errorCode('CLI_REAUTH_REQUIRED');
      let result;
      try { result = await auth.getAccessToken(refresh, []); }
      catch { throw errorCode('CLI_REAUTH_REQUIRED'); }
      // firebase-tools historically returns refreshToken as access on 400/401.
      // NEVER send a refresh token as a resource-server Bearer credential.
      if (!result?.access_token || result.access_token === refresh) throw errorCode('CLI_REAUTH_REQUIRED');
      access = result.access_token;
      return access;
    },
  };
}

function productionRequest({ session, fetchImpl = fetch, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  const metrics = { httpStatuses: {}, refreshAttempts: 0, projectConfirmed: false };
  const request = async ({ url, method, body }) => {
    assertReadRequest({ url, method, body });
    let token = await session.token(), refreshed = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      let response;
      try {
        response = await fetchImpl(url, { method, redirect: 'error', signal: AbortSignal.timeout(15000),
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}) });
      } catch { throw errorCode('READ_TRANSPORT_FAILED'); }
      metrics.httpStatuses[response.status] = (metrics.httpStatuses[response.status] || 0) + 1;
      if (response.status === 401 && !refreshed) {
        await response.body?.cancel();
        metrics.refreshAttempts++; refreshed = true;
        token = await session.refresh(); continue;
      }
      if ([429, 500, 502, 503, 504].includes(response.status) && attempt < 3) {
        await response.body?.cancel(); await sleep(250 * 2 ** attempt); continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        throw errorCode([401, 403, 404, 429, 500, 502, 503, 504].includes(response.status) ? `HTTP_${response.status}` : 'READ_HTTP_FAILED');
      }
      let result;
      try { result = await response.json(); } catch { throw errorCode('INVALID_RESPONSE'); }
      if (url === PROJECT_URL && result?.projectId === PROJECT) metrics.projectConfirmed = true;
      return result;
    }
    throw errorCode('READ_RETRY_EXHAUSTED');
  };
  return { request, metrics };
}

async function main(argv) {
  // Exact explicit flags; invalid invocations cannot import auth or open network.
  if (argv.length !== 3 || argv[0] !== '--project' || argv[1] !== PROJECT || argv[2] !== '--read-only-audit') {
    throw errorCode('EXPLICIT_TARGET_AND_READ_ONLY_AUDIT_REQUIRED');
  }
  let transport, reader;
  const timeout = setTimeout(() => {
    process.stdout.write(JSON.stringify({ mode: 'AUTHORIZED_PRODUCTION_METADATA_READ_ONLY', project: PROJECT,
      status: 'blocked', reason: 'AUDIT_TIMEOUT', counts: null, partial: true,
      metrics: reader?.metrics, transport: transport?.metrics }) + '\n');
    process.exit(1);
  }, 120000);
  try {
    transport = productionRequest({ session: cliSession() });
    reader = createReader({ request: transport.request });
    const report = await reader.audit();
    process.stdout.write(JSON.stringify({ ...report, transport: transport.metrics }, null, 2) + '\n');
  } catch (error) {
    const allowed = ['CLI_SESSION_MISSING', 'CLI_REAUTH_REQUIRED', 'UNSUPPORTED_AUTH_ENVIRONMENT',
      'HTTP_401', 'HTTP_403', 'HTTP_404', 'HTTP_429', 'HTTP_500', 'HTTP_502', 'HTTP_503', 'HTTP_504',
      'READ_TRANSPORT_FAILED', 'READ_HTTP_FAILED', 'INVALID_RESPONSE', 'PROJECT_MISMATCH',
      'UNSAFE_RESPONSE_FIELD', 'UNSAFE_RESPONSE_TYPE', 'MISSING_SNAPSHOT_TIME', 'INVALID_PAGINATION'];
    process.stdout.write(JSON.stringify({ mode: 'AUTHORIZED_PRODUCTION_METADATA_READ_ONLY', project: PROJECT,
      observedAt: new Date().toISOString(), status: 'blocked',
      reason: allowed.includes(error?.auditCode) ? error.auditCode : 'AUDIT_FAILED_CLOSED',
      counts: null, partial: true, metrics: reader?.metrics, transport: transport?.metrics }) + '\n');
    process.exitCode = 1;
  } finally { clearTimeout(timeout); }
}
if (require.main === module) main(process.argv.slice(2)).catch(() => {
  process.stderr.write('EXPLICIT_TARGET_AND_READ_ONLY_AUDIT_REQUIRED\n'); process.exitCode = 1;
});
module.exports = { productionRequest, cachedSession, firebaseToolsRoot, main };
