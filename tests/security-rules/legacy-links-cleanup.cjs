const { PROJECT, ROOT, planExpiredCleanup, cleanupSummary, emulatorCleanupTransport } = require('./legacy-link-cleanup.cjs');
async function main(argv) {
  if (argv.length > 1 || argv.length === 1 && !['--dry-run', '--dry-run-emulator', '--apply-emulator'].includes(argv[0])) {
    throw new Error('SYNTHETIC_OR_FIXED_EMULATOR_ONLY');
  }
  const emulator = argv[0]?.endsWith('-emulator') ? emulatorCleanupTransport() : null;
  const snapshot = emulator ? await emulator.snapshot() : { project: PROJECT,
    readTime: '2026-11-28T12:00:00Z', documents: [{
      name: `${ROOT}/public_links/${'S'.repeat(20)}`, updateTime: '2026-11-01T12:00:00Z',
      fields: { expiresAt: { timestampValue: '2026-11-27T12:00:00Z' }, status: { stringValue: 'active' } },
    }] };
  const plan = planExpiredCleanup(snapshot);
  const applied = argv[0] === '--apply-emulator' ? await emulator.apply(plan) : { applied: 0, conflicts: 0 };
  const postApply = argv[0] === '--apply-emulator'
    ? cleanupSummary(planExpiredCleanup(await emulator.snapshot())).plannedWrites : null;
  process.stdout.write(JSON.stringify({ ...cleanupSummary(plan), ...applied, postApplyPlannedWrites: postApply,
    noOpReceiptScope: 'current-process-only; restart-conservatively-cleans-again' }, null, 2) + '\n');
  if (applied.conflicts) process.exitCode = 1;
}
if (require.main === module) main(process.argv.slice(2)).catch(() => {
  process.stderr.write('CLEANUP_FAILED_CLOSED_SYNTHETIC_OR_FIXED_EMULATOR_ONLY\n'); process.exitCode = 1;
});
module.exports = { main };
