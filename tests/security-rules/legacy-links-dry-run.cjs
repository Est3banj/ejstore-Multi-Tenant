#!/usr/bin/env node
const { planLegacyLinks, auditSummary } = require('./legacy-link-plan.cjs');
const { syntheticFixture } = require('./legacy-link-fixture.cjs');

// Exact arguments only: no --apply, arbitrary file reads, project/env fallback,
// SDK initialization, ADC, network or output files. No production mode exists.
if (JSON.stringify(process.argv.slice(2)) !== JSON.stringify(['--dry-run', '--synthetic'])) {
  process.stderr.write('Uso: node tests/security-rules/legacy-links-dry-run.cjs --dry-run --synthetic\n');
  process.exitCode = 2;
} else {
  try {
    process.stdout.write(`${JSON.stringify(auditSummary(planLegacyLinks(syntheticFixture())), null, 2)}\n`);
  } catch {
    process.stderr.write('LOCAL_METADATA_DRY_RUN_FAILED\n');
    process.exitCode = 1;
  }
}
