"""Offline authorization regressions. Never installs dependencies or builds."""
import importlib.util
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

os.environ.setdefault("GITHUB_WORKSPACE", str(Path(__file__).resolve().parents[2]))
spec = importlib.util.spec_from_file_location("recipe", Path(__file__).with_name("recipe.py"))
recipe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recipe)


class AuthorizationTests(unittest.TestCase):
    def test_preview_uses_official_default_without_production_flag(self):
        self.assertEqual(recipe.build_command("vc.js", "preview"),
                         ["node", "vc.js", "build", "--standalone", "--non-interactive"])

    def test_production_build_remains_explicit(self):
        self.assertEqual(recipe.build_command("vc.js", "production"),
                         ["node", "vc.js", "build", "--prod", "--standalone", "--non-interactive"])

    def test_unsupported_target_rejected(self):
        with self.assertRaises(AssertionError):
            recipe.build_command("vc.js", "staging")

    def test_sdk_documentation_is_not_a_runtime_reference(self):
        recipe.reject_host_reference(b"* const localFilename = '/Users/stephen/Photos/image.png';")
        with self.assertRaises(AssertionError):
            recipe.reject_host_reference(b"require('/Users/esteban/ejstore-Multi-Tenant/api.cjs')")

    def setUp(self):
        self.env = patch.dict(os.environ, {"GITHUB_EVENT_NAME": "workflow_dispatch",
            "APPROVED_SOURCE": recipe.SOURCE, "GITHUB_REPOSITORY": recipe.REPOSITORY})
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_wrong_source_rejected_before_network(self):
        with patch.dict(os.environ, {"APPROVED_SOURCE": "0" * 40}), patch.object(recipe, "run") as run:
            with self.assertRaises(AssertionError):
                recipe.proof()
            run.assert_not_called()

    def test_automatic_event_rejected_before_network(self):
        with patch.dict(os.environ, {"GITHUB_EVENT_NAME": "push"}), patch.object(recipe, "run") as run:
            with self.assertRaises(AssertionError):
                recipe.proof()
            run.assert_not_called()

    def test_success_for_different_commit_is_not_proof(self):
        with patch.object(recipe, "run", return_value=json.dumps({"head_sha": "0" * 40, "conclusion": "success"})), patch.object(recipe, "write") as write:
            with self.assertRaises(AssertionError):
                recipe.proof()
            write.assert_not_called()

    def test_failed_source_ci_is_rejected(self):
        with patch.object(recipe, "run", return_value=json.dumps({"head_sha": recipe.SOURCE, "conclusion": "failure"})), patch.object(recipe, "write") as write:
            with self.assertRaises(AssertionError):
                recipe.proof()
            write.assert_not_called()


if __name__ == "__main__":
    unittest.main()
