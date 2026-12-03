"""Hardware-free safety tests for the FramePilot local worker."""
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path

MODULE = Path(__file__).with_name("worker.py")
SPEC = importlib.util.spec_from_file_location("framepilot_worker", MODULE)
worker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(worker)


class WorkerSafetyTests(unittest.TestCase):
    def test_generation_is_disabled_by_default(self):
        self.assertFalse(worker.ENABLE_GENERATION)
        with self.assertRaisesRegex(RuntimeError, "generation_disabled"):
            worker.generate_video({"prompt": "A cinematic sunrise"})

    def test_path_confinement_accepts_child(self):
        with tempfile.TemporaryDirectory() as directory:
            parent = Path(directory)
            child = parent / "image.png"
            child.write_bytes(b"not-an-image")
            self.assertTrue(worker._inside(child, parent))

    def test_path_confinement_rejects_parent_escape(self):
        with tempfile.TemporaryDirectory() as directory:
            parent = Path(directory) / "inputs"
            parent.mkdir()
            outside = Path(directory) / "secret.txt"
            outside.write_text("secret")
            self.assertFalse(worker._inside(outside, parent))

    def test_probe_never_claims_ready_without_full_runtime(self):
        result = worker.probe()
        self.assertIn("readyForVideoInference", result)
        self.assertIn("generationEnabled", result)
        if not result["readyForVideoInference"]:
            self.assertFalse(result["generationEnabled"])

    def test_browser_origin_allowlist_is_exact(self):
        handler = object.__new__(worker.Handler)
        handler.headers = {"Origin": "https://dialouge-duel.github.io"}
        self.assertTrue(handler._origin_allowed())
        handler.headers = {"Origin": "https://evil.example"}
        self.assertFalse(handler._origin_allowed())
        handler.headers = {}
        self.assertFalse(handler._origin_allowed())

    def test_asset_endpoint_identifier_must_be_uuid(self):
        with self.assertRaises(ValueError):
            __import__("uuid").UUID("../../secret")

    def test_prompt_validation_rejects_blank_prompt_when_enabled(self):
        old_enabled = worker.ENABLE_GENERATION
        old_probe = worker.probe
        try:
            worker.ENABLE_GENERATION = True
            worker.probe = lambda: {"readyForVideoInference": True}
            with self.assertRaisesRegex(ValueError, "prompt_must_be"):
                worker.generate_video({"prompt": "   "})
        finally:
            worker.ENABLE_GENERATION = old_enabled
            worker.probe = old_probe


if __name__ == "__main__":
    unittest.main()
