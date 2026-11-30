"""Offline contract check; requires existing Python + PyYAML, never installs tools."""
import json
from pathlib import Path
import re
import subprocess

import yaml

root = Path(__file__).resolve().parents[2]
path = root / ".github/workflows/security-compatibility.yml"
text = path.read_text()
# BaseLoader preserves the literal key `on` (YAML 1.1 SafeLoader makes it True).
workflow = yaml.load(text, Loader=yaml.BaseLoader)
assert set(workflow) == {"name", "on", "permissions", "concurrency", "jobs"}
assert workflow["on"] == {"workflow_dispatch": ""}
assert workflow["permissions"] == {"contents": "read"}
assert workflow["concurrency"]["cancel-in-progress"] == "false"
assert set(workflow["jobs"]) == {"validation"}
job = workflow["jobs"]["validation"]
assert set(job) == {"name", "runs-on", "timeout-minutes", "defaults", "env", "steps"}
assert job["runs-on"] == "ubuntu-24.04"
assert 1 <= int(job["timeout-minutes"]) <= 30
assert job["defaults"] == {"run": {"shell": "bash"}}
assert not re.search(r"secrets\s*\.|id-token|service.account|environment:|continue-on-error|workflow_run|workflow_call", text, re.I)
assert not re.search(r"\b(build|deploy|publish)\b", "\n".join(step.get("run", "") for step in job["steps"]), re.I)
assert not re.search(r"\|\|\s*true|\bnpx\b", text)
uses = {step["uses"]: step.get("with", {}) for step in job["steps"] if "uses" in step}
assert set(uses) == {"actions/checkout@v4", "actions/setup-node@v4", "actions/setup-java@v4"}
assert uses["actions/checkout@v4"] == {"persist-credentials": "false", "fetch-depth": "0"}
assert uses["actions/setup-node@v4"] == {"node-version": "22"}
assert uses["actions/setup-java@v4"] == {"distribution": "temurin", "java-version": "21"}
gates = []
installs = []
for step in job["steps"]:
    assert set(step) <= {"name", "uses", "with", "run"}
    if "run" not in step:
        continue
    script = step["run"]
    subprocess.run(["bash", "-n"], input=script, text=True, check=True)
    gates.extend(re.findall(r"^node tests/security-rules/manual-validation.mjs (\w+)$", script, re.M))
    for line in script.splitlines():
        if line.startswith("npm "):
            if line == "npm run validate:vercel":
                continue
            assert re.fullmatch(r"npm ci(?: --prefix (?:tests/security-(?:tools|rules|frontend|p0)|api|functions))? --ignore-scripts --no-audit --no-fund", line)
            installs.append(line.split()[3] if "--prefix" in line else ".")
assert gates == []  # The shared local/CI entry now owns the ordered source gates.
assert sum(step.get("run") == "npm run validate:vercel" for step in job["steps"]) == 1
runner = (root / "scripts/validate-vercel.mjs").read_text()
for command in ["'run', 'typecheck'", "'run', 'test:api'", "tests/security-rules/run-backend.mjs", "tests/security-p0/run.mjs", "'membership'", "['tests/security-rules/manual-validation.mjs']"]:
    assert command in runner, command
assert not re.search(r"/Users/|/tmp/|\b(build|deploy|publish)\b", "\n".join(line for line in runner.splitlines() if not line.lstrip().startswith("//")), re.I)
assert [step.get("run") for step in job["steps"] if step["name"].startswith("Committed API source preflight")] == [
    'node tests/security-rules/api-source-preflight.cjs --ref "$GITHUB_SHA" --root-directory .',
]
legacy_commands = [step.get("run", "") for step in job["steps"] if step["name"].startswith("Legacy ")]
assert [step.get("run") for step in job["steps"] if step["name"].startswith("Locked API cold start")] == [
    'node tests/security-rules/api-boot.cjs --ref "$GITHUB_SHA"',
]
assert [step.get("run") for step in job["steps"] if step["name"] == "API source preflight regressions"] == [
    'node --test tests/security-rules/api-source-preflight.test.cjs',
]
assert legacy_commands == [
    "node tests/security-rules/legacy-link-ci.mjs",
]
assert installs == ["tests/security-tools", "tests/security-rules", "tests/security-frontend", "tests/security-p0", ".", "api", "functions"]
assert (root / "tests/security-rules/manual-validation.mjs").is_file()
for package in installs:
    descriptor = json.loads((root / package / "package.json").read_text())
    lock = json.loads((root / package / "package-lock.json").read_text())
    assert descriptor.get("devDependencies", {}) == lock["packages"][""].get("devDependencies", {})
    assert descriptor.get("dependencies", {}) == lock["packages"][""].get("dependencies", {})
    for name, entry in lock["packages"].items():
        if "resolved" in entry:
            if package == "." and entry["resolved"] == "src/dataconnect-generated":
                assert entry.get("link") is True
            else:
                assert entry["resolved"].startswith("https://registry.npmjs.org/"), name
                assert entry.get("integrity"), name
tools = json.loads((root / "tests/security-tools/package-lock.json").read_text())
assert tools["packages"]["node_modules/firebase-tools"]["version"] == "15.15.0"
assert "test:baseline" not in text and "diagnostic:denial" not in text
for workflow_path in (root / '.github/workflows').glob('*.yml'):
    other = yaml.load(workflow_path.read_text(), Loader=yaml.BaseLoader)
    assert other['on'] == {'workflow_dispatch': ''}, workflow_path
    assert other['permissions'] == {'contents': 'read'}, workflow_path
    for other_job in other['jobs'].values():
        for step in other_job['steps']:
            script = step.get('run', '')
            subprocess.run(['bash', '-n'], input=script, text=True, check=True)
            assert not re.search(r'secrets\s*\.|\|\|\s*true|npm run build|firebase deploy|vercel deploy|emulators:start', script), workflow_path
            assert not re.search(r'action-hosting-deploy|setup-firebase', step.get('uses', '')), workflow_path
ci = yaml.load((root / '.github/workflows/ci.yml').read_text(), Loader=yaml.BaseLoader)
ci_commands = [step.get('run') for job in ci['jobs'].values() for step in job['steps']]
assert 'npm run lint' in ci_commands
assert 'npm --prefix functions run lint' in ci_commands
package = json.loads((root / 'package.json').read_text())
assert package['scripts']['test:e2e'] == 'node scripts/e2e-gate.mjs'
assert 'cypress' not in package.get('dependencies', {})
assert 'cypress' not in package.get('devDependencies', {})
root_lock = json.loads((root / 'package-lock.json').read_text())
assert not any(name == 'node_modules/cypress' or name.startswith('node_modules/@cypress/') for name in root_lock['packages'])
for alias in ['test:e2e:open', 'test:e2e:staging', 'test:e2e:production']:
    assert package['scripts'][alias] == 'npm run diagnostic:e2e:frozen'
assert package['scripts']['diagnostic:e2e:frozen'].startswith('node -e ')
assert 'console.log(' in package['scripts']['diagnostic:e2e:frozen']
assert 'scripts/vercel-source-boundary.mjs' in runner
print("PASS: manual-only YAML, read-only permissions, seven locks, shared Vercel source gate + legacy, no release commands, Bash syntax")
