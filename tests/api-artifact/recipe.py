"""Explicit manual Linux API build. No remote platform credentials or release commands."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile

SOURCE = "ca87f97ed8b3047374f929b103c565f4d24803e2"
PRIOR_RUN = 46211804904
REPOSITORY = "Est3banj/ejstore-Multi-Tenant"
RECIPE = Path(__file__).resolve().parents[2]
WORKSPACE = Path(os.environ["GITHUB_WORKSPACE"]).resolve()
EVIDENCE = WORKSPACE / "evidence"


def run(args, cwd=WORKSPACE, env=None):
    try:
        return subprocess.check_output(args, cwd=cwd, env=env, text=True,
                                       stderr=subprocess.PIPE, timeout=900).strip()
    except subprocess.CalledProcessError as error:
        if env is not None:  # Only credential-free child environments.
            print(error.stdout or "", error.stderr or "", file=sys.stderr)
        raise


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def reject_host_reference(data):
    # SDK documentation includes /Users/stephen examples, not runtime imports.
    # Real module resolution is independently checked by the relocated smoke.
    assert b"/Users/esteban/" not in data, "Original macOS workspace reference"


def write(name, value):
    EVIDENCE.mkdir(exist_ok=True)
    (EVIDENCE / name).write_text(json.dumps(value, indent=2) + "\n")


def build_command(cli, target):
    assert target in {"preview", "production"}, "Unsupported artifact target"
    # The official build command defaults to preview; --prod selects production.
    return ["node", str(cli), "build", *(["--prod"] if target == "production" else []),
            "--standalone", "--non-interactive"]


def proof():
    assert os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch"
    assert os.environ["APPROVED_SOURCE"] == SOURCE
    assert os.environ["GITHUB_REPOSITORY"] == REPOSITORY
    prefix = ["gh", "api", f"repos/{REPOSITORY}/actions/runs/{PRIOR_RUN}"]
    prior = json.loads(run(prefix))
    assert prior["head_sha"] == SOURCE and prior["conclusion"] == "success"
    assert prior["event"] == "workflow_dispatch"
    assert prior["path"] == ".github/workflows/security-compatibility.yml"
    jobs = json.loads(run(prefix[:-1] + [prefix[-1] + "/jobs"]))["jobs"]
    job = next(j for j in jobs if j["name"] == "Isolated security and compatibility / Node 22")
    assert job["conclusion"] == "success"
    required = {"Committed API source preflight (not an artifact gate)",
                "Locked API cold start (real packages, no application network)",
                "Frozen candidate source gate and explicit release NO-GO"}
    assert required <= {s["name"] for s in job["steps"] if s["conclusion"] == "success"}
    write("source-ci-proof.json", {"source_sha": SOURCE, "run_id": PRIOR_RUN,
          "url": prior["html_url"], "conclusion": prior["conclusion"],
          "successful_steps": [s["name"] for s in job["steps"] if s["conclusion"] == "success"]})


def build():
    target = os.environ["ARTIFACT_TARGET"]
    assert target in {"preview", "production"}, "Unsupported artifact target"
    assert sys.platform == "linux" and platform.machine() == "x86_64"
    assert os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch"
    assert json.loads((EVIDENCE / "source-ci-proof.json").read_text())["source_sha"] == SOURCE
    source = WORKSPACE / "candidate-sources"
    assert run(["git", "rev-parse", "HEAD"], source) == SOURCE
    assert not run(["git", "status", "--porcelain"], source)
    recipe_sha = run(["git", "rev-parse", "HEAD"], RECIPE)
    assert recipe_sha == os.environ["GITHUB_SHA"]
    home = WORKSPACE / "isolated-home"
    home.mkdir()
    # Never inherit runner tokens, ADC, project credentials, NODE_PATH or npm auth.
    env = {"PATH": os.environ["PATH"], "HOME": str(home), "CI": "true",
           "VERCEL_TELEMETRY_DISABLED": "1", "NO_COLOR": "1",
           "npm_config_registry": "https://registry.npmjs.org/"}
    assert run(["node", "--version"], env=env) == "v22.23.5"
    preflight = json.loads(run(["node", "tests/security-rules/api-source-preflight.cjs",
                               "--ref", SOURCE, "--root-directory", "."], source, env))
    assert preflight["sourceGate"] == "PASS" and preflight["sourceCount"] == 48
    write("source-preflight.json", preflight)
    pkg = json.loads((source / "package.json").read_text())
    assert not pkg.get("scripts", {}).keys() & {"preinstall", "install", "postinstall", "prepare"}
    run(["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], RECIPE / "tests/api-artifact", env)
    run(["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], source, env)
    cli = RECIPE / "tests/api-artifact/node_modules/vercel/dist/vc.js"
    # Cached non-secret settings avoid linking, pulling environment or remote creation.
    (source / ".vercel").mkdir()
    (source / ".vercel/project.json").write_text(json.dumps({
        "projectId": "prj_jvI9gtROT69vHWRL1szzwYb5ZKUf",
        "orgId": "team_vUinIS86mBjwkJTcx0iN9VgF", "projectName": "ejstore-api",
        "settings": {"framework": None, "nodeVersion": "22.x", "rootDirectory": None,
                     "buildCommand": None, "installCommand": None, "outputDirectory": None}}))
    command = build_command(cli, target)
    # Logs are not uploaded: output evidence contains only allowlisted metadata.
    result = subprocess.run(command, cwd=source, env=env, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=900)
    (WORKSPACE / "api-build.log").write_text(result.stdout)
    if result.returncode:
        print(result.stdout)
        raise RuntimeError("Standalone API build failed")
    output = source / ".vercel/output"
    assert json.loads((output / "config.json").read_text())["version"] == 3
    assert json.loads((output / "builds.json").read_text())["target"] == target
    relocated = WORKSPACE / "relocated-api-output"
    shutil.copytree(output, relocated, symlinks=True)
    files = []
    for file in sorted(relocated.rglob("*")):
        relative = file.relative_to(relocated).as_posix()
        assert file.resolve().is_relative_to(relocated.resolve()), relative
        assert not set(file.relative_to(relocated).parts) & {".git", ".npmrc", ".env", ".env.local", ".env.production", "project.json"}
        assert not file.name.startswith(".env"), relative
        if not file.is_file():
            continue
        data = file.read_bytes()
        assert data[:4] not in [b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xca\xfe\xba\xbe"], relative
        reject_host_reference(data)
        import re
        assert not re.search(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\s+[A-Za-z0-9+/=\r\n]{64,}-----END", data), relative
        files.append({"path": relative, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    function = relocated / "functions/api.cjs.func"
    config = json.loads((function / ".vc-config.json").read_text())
    assert config["runtime"] == "nodejs22.x" and config["architecture"] == "x86_64"
    smoke_env = {**env, "VERCEL": "1", "NODE_ENV": "production", "GOOGLE_CLOUD_PROJECT": "demo-ejstore-boot",
                 "FIREBASE_CONFIG": '{"projectId":"demo-ejstore-boot"}',
                 "FIRESTORE_EMULATOR_HOST": "127.0.0.1:9098",
                 "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"}
    # Hide original source: cold start must depend ONLY on the relocated output.
    hidden = WORKSPACE / "source-hidden-after-build"
    source.rename(hidden)
    smoke = json.loads(run(["node", str(RECIPE / "tests/api-artifact/smoke.cjs"), str(function)], relocated, smoke_env))
    source = hidden
    assert not run(["git", "diff", "--name-only", "HEAD"], source)
    write("packaged-smoke.json", smoke)
    archive = EVIDENCE / "api-build-output.tar.gz"
    with tarfile.open(archive, "w:gz", dereference=False) as tar:
        tar.add(relocated, arcname=".vercel/output")
    write("output-files.json", files)
    # Record actual dynamically selected official builder, without claiming byte reproducibility.
    builders = []
    for entry in json.loads((relocated / "builds.json").read_text())["builds"]:
        assert entry["require"] == "@vercel/node"
        for parent in Path(entry["requirePath"]).parents:
            p = parent / "package.json"
            if p.is_file():
                value = json.loads(p.read_text())
                if value.get("name") == "@vercel/node":
                    builders.append(value["version"])
                    break
    assert builders, "Official builder version must be observable"
    write("manifest.json", {
        "status": "LINUX_X64_PACKAGED_API_SMOKE_PASS", "source_sha": SOURCE,
        "source_tree_sha": run(["git", "rev-parse", "HEAD^{tree}"], source),
        "source_unmodified": True, "recipe_commit": recipe_sha,
        "workflow_ref": os.environ["GITHUB_WORKFLOW_REF"],
        "run_id": os.environ["GITHUB_RUN_ID"], "run_attempt": os.environ["GITHUB_RUN_ATTEMPT"],
        "run_url": f'https://github.com/{REPOSITORY}/actions/runs/{os.environ["GITHUB_RUN_ID"]}',
        "platform": "linux-x64", "node": run(["node", "--version"], env=env),
        "npm": run(["npm", "--version"], env=env),
        "vercel": json.loads((cli.parents[1] / "package.json").read_text())["version"],
        "vercel_node_builder_versions": sorted(set(builders)),
        "source_lock_sha256": digest(source / "package-lock.json"),
        "tool_lock_sha256": digest(RECIPE / "tests/api-artifact/package-lock.json"),
        "api_build_command": ["vercel", *command[2:]], "artifact_target": target,
        "artifact": {"name": archive.name, "bytes": archive.stat().st_size,
                     "sha256": digest(archive), "file_count": len(files)},
        "prior_source_ci": PRIOR_RUN, "frontend_rebuilt": False,
        "releaseReady": False, "production_iam_verified": False,
        "scope": "Linux packaged API qualification only; no remote environment or cutover qualification"})
    print((EVIDENCE / "manifest.json").read_text())


if __name__ == "__main__":
    assert len(sys.argv) == 2 and sys.argv[1] in {"proof", "build"}
    {"proof": proof, "build": build}[sys.argv[1]]()
