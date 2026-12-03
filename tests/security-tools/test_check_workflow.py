"""Offline mutations of the reconciled workflow; no CI dispatch or build."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]


class WorkflowContractTests(unittest.TestCase):
    def test_reviewed_workflow_and_negative_mutations(self):
        with tempfile.TemporaryDirectory(prefix="workflow-contract-") as directory:
            root = Path(directory)
            for name in ["scripts", "api", "functions", "src", "package.json", "package-lock.json"]:
                (root / name).symlink_to(ROOT / name)
            shutil.copytree(ROOT / ".github/workflows", root / ".github/workflows")
            (root / "tests/security-tools").mkdir(parents=True)
            shutil.copyfile(Path(__file__).with_name("check-workflow.py"), root / "tests/security-tools/check-workflow.py")
            for name in ["security-rules", "security-frontend", "security-p0"]:
                (root / "tests" / name).symlink_to(ROOT / "tests" / name)
            for name in ["package.json", "package-lock.json"]:
                (root / "tests/security-tools" / name).symlink_to(ROOT / "tests/security-tools" / name)
            workflow = root / ".github/workflows/security-compatibility.yml"
            original = workflow.read_text()
            guard = root / "vercel.json"
            guard_text = (ROOT / "vercel.json").read_text()
            guard.write_text(guard_text)

            def check(expected):
                result = subprocess.run([sys.executable, str(root / "tests/security-tools/check-workflow.py")],
                                        capture_output=True, text=True)
                if expected:
                    self.assertEqual(result.returncode, 0, result.stderr)
                else:
                    self.assertNotEqual(result.returncode, 0, result.stdout)

            check(True)
            mutations = [
                ("  workflow_dispatch:\n", "  push:\n  workflow_dispatch:\n"),
                ("default: false", "default: true"),
                ("&& inputs.generate_linux_api == true", "|| inputs.generate_linux_api == true"),
                ("ref: ca87f97ed8b3047374f929b103c565f4d24803e2", "ref: main"),
                ("recipe.py proof", "recipe.py proof --unchecked"),
                ("recipe.py build", "recipe.py build --unchecked"),
                ("ARTIFACT_TARGET: ${{ inputs.artifact_target }}", "ARTIFACT_TARGET: production"),
                ("run: npm run validate:vercel", "run: npm run lint"),
                ("actions: read", "actions: write"),
                ("persist-credentials: false", "persist-credentials: true"),
                ("  linux_api:\n", "  unexpected:\n    runs-on: ubuntu-24.04\n    steps: []\n  linux_api:\n"),
                ("GH_TOKEN: ${{ github.token }}", "GH_TOKEN: ${{ secrets.DEPLOY_TOKEN }}"),
            ]
            for before, after in mutations:
                with self.subTest(mutation=before):
                    self.assertIn(before, original)
                    workflow.write_text(original.replace(before, after, 1))
                    check(False)
            workflow.write_text(original)
            guard.write_text(guard_text.replace('"ops/reconcile-delivery-d3c8d39": false', '"ops/reconcile-delivery-d3c8d39": true'))
            check(False)
            guard.write_text(guard_text)
            unknown = root / ".github/workflows/unreviewed.yaml"
            unknown.write_text("on: push\njobs: {}\n")
            check(False)
            unknown.unlink()
            check(True)


if __name__ == "__main__":
    unittest.main()
