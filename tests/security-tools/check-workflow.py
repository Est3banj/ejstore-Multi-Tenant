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
inputs = workflow["on"]["workflow_dispatch"]["inputs"]
assert set(inputs) == {"generate_linux_api", "artifact_source_sha", "artifact_target"}
assert inputs["generate_linux_api"]["type"] == "boolean"
assert inputs["generate_linux_api"]["default"] == "false"
assert inputs["artifact_source_sha"]["default"] == "ca87f97ed8b3047374f929b103c565f4d24803e2"
assert inputs["artifact_target"] == {"description": "Build output target only; never deploys",
    "type": "choice", "options": ["preview", "production"], "default": "preview"}
assert set(workflow["on"]) == {"workflow_dispatch"}
assert workflow["permissions"] == {"contents": "read"}
assert workflow["concurrency"]["cancel-in-progress"] == "false"
assert set(workflow["jobs"]) == {"validation", "linux_api"}
job = workflow["jobs"]["validation"]
assert set(job) == {"if", "name", "runs-on", "timeout-minutes", "defaults", "env", "steps"}
assert job["if"] == "${{ github.event_name == 'workflow_dispatch' && !inputs.generate_linux_api }}"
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
            assert re.fullmatch(r"npm ci --prefix tests/security-(tools|rules|frontend|p0) --ignore-scripts --no-audit --no-fund", line)
            installs.append(line.split()[3])
assert gates == ["candidate", "handlers", "frontend", "runtime", "readiness"]
assert [step.get("run") for step in job["steps"] if step["name"].startswith("Committed API source preflight")] == [
    'node tests/security-rules/api-source-preflight.cjs --ref "$GITHUB_SHA" --root-directory .',
]
assert [step.get("run") for step in job["steps"] if step["name"] == "API source preflight regressions"] == [
    'node --test tests/security-rules/api-source-preflight.test.cjs',
]
assert [step.get("run") for step in job["steps"] if step["name"].startswith("Locked API cold start")] == [
    'node tests/security-rules/api-boot.cjs --ref "$GITHUB_SHA"',
]
assert installs == ["tests/security-tools", "tests/security-rules", "tests/security-frontend", "tests/security-p0"]
assert [step.get("run") for step in job["steps"] if step["name"] == "Frozen candidate source gate and explicit release NO-GO"] == [
    'node tests/security-rules/release-source-ci.cjs',
]
assert sum(step.get("run") == "node tests/security-p0/run.mjs" for step in job["steps"]) == 1
assert (root / "tests/security-rules/manual-validation.mjs").is_file()
for package in installs:
    descriptor = json.loads((root / package / "package.json").read_text())
    lock = json.loads((root / package / "package-lock.json").read_text())
    assert descriptor["devDependencies"] == lock["packages"][""]["devDependencies"]
    for name, entry in lock["packages"].items():
        if "resolved" in entry:
            assert entry["resolved"].startswith("https://registry.npmjs.org/"), name
            assert entry.get("integrity"), name
tools = json.loads((root / "tests/security-tools/package-lock.json").read_text())
assert tools["packages"]["node_modules/firebase-tools"]["version"] == "15.15.0"
assert "test:baseline" not in text and "diagnostic:denial" not in text
artifact = workflow["jobs"]["linux_api"]
assert set(artifact) == {"name", "if", "runs-on", "timeout-minutes", "permissions", "steps"}
assert artifact["if"] == "${{ github.event_name == 'workflow_dispatch' && inputs.generate_linux_api == true }}"
assert artifact["permissions"] == {"contents": "read", "actions": "read"}
assert artifact["runs-on"] == "ubuntu-24.04" and int(artifact["timeout-minutes"]) == 20
assert [s.get("run") for s in artifact["steps"] if "run" in s] == [
    "python3 recipe/tests/api-artifact/recipe.py proof",
    "python3 recipe/tests/api-artifact/recipe.py build",
]
assert [s["with"] for s in artifact["steps"] if s.get("uses") == "actions/checkout@v4"] == [
    {"path": "recipe", "persist-credentials": "false"},
    {"ref": inputs["artifact_source_sha"]["default"], "path": "candidate-sources", "persist-credentials": "false"},
]
assert artifact["steps"][1]["env"] == {
    "GH_TOKEN": "${{ github.token }}", "APPROVED_SOURCE": "${{ inputs.artifact_source_sha }}"}
assert artifact["steps"][3]["with"] == {"node-version": "22.23.5"}
assert artifact["steps"][4]["env"] == {"ARTIFACT_TARGET": "${{ inputs.artifact_target }}"}
assert artifact["steps"][5]["uses"] == "actions/upload-artifact@v4"
assert artifact["steps"][5]["with"]["path"] == "evidence/"
assert artifact["steps"][5]["with"]["if-no-files-found"] == "error"
assert not re.search(r"\b(deploy|publish|pull|promote|rollback)\b", "\n".join(s.get("run", "") for s in artifact["steps"]), re.I)
assert {p.name for p in path.parent.glob("*.yml")} == {"security-compatibility.yml", "ci-cd.yml"}
legacy = yaml.load((path.parent / "ci-cd.yml").read_text(), Loader=yaml.BaseLoader)
assert set(legacy) == {"name", "on", "permissions", "jobs"}
assert legacy["on"] == {"workflow_dispatch": ""}
assert legacy["permissions"] == {"contents": "read"}
assert set(legacy["jobs"]) == {"deprecated"}
assert legacy["jobs"]["deprecated"] == {
    "runs-on": "ubuntu-24.04", "timeout-minutes": "1", "steps": [{
        "name": "Explain supported validation",
        "run": "printf '%s\\n' 'Legacy publication is disabled. Use Manual security and compatibility (no release) for source validation.'"}]}
config = json.loads((root / "vercel.json").read_text())
assert config["git"]["deploymentEnabled"] == {"main": False, "feature/landing-page": False}
print("PASS: manual-only YAML, read-only permissions, four isolated locks, five gates + P0, no release commands, Bash syntax")
