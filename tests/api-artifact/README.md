# Manual Linux API artifact

Explicitly authorized API-only qualification for immutable source
`ca87f97ed8b3047374f929b103c565f4d24803e2`. The existing registered manual
workflow defaults to its original validation job. Opt in using
`generate_linux_api=true`, the exact `artifact_source_sha`, and
`artifact_target=preview` (the default). Production-target artifacts require the
explicit choice `production`; neither choice creates a deployment. The recipe
uses the official CLI's default preview build or its `--prod` build flag, verifies
the generated `builds.json` target, and records the actual command and target in
the manifest. It never edits the generated target metadata.

The opt-in job checks successful source CI run `46211804904`, checks out recipe
and source separately without persisted Git credentials, uses official Node
22.23.5 and locked Vercel CLI 53.3.2, builds standalone, relocates output and
hides source before loading the packaged handler. Only loopback smoke HTTP is
allowed; synthetic demo SDK configuration and an empty HOME are used. Build
subprocesses receive an explicit environment allowlist without runner tokens.
The official builder version is recorded as resolved, not assumed immutable.

Upload contains only the Build Output API archive, file hashes, prior CI proof,
source preflight, smoke results and provenance manifest. Recipe commit and source
commit are distinct. Root application lifecycle hooks are rejected, dependency
installation uses `--ignore-scripts`. No frontend build or platform release is
performed. Runtime IAM, remote domains and migration/cutover remain unqualified.

Cached project identity and Node 22 settings are non-secret inputs from the prior
read-only platform inspection; no platform linking or environment pull occurs.
