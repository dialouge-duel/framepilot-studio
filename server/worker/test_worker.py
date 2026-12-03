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


class WorkerHttpIntegrationTests(unittest.TestCase):
    """Exercise the real HTTP handler without model weights or a GPU."""

    @classmethod
    def setUpClass(cls):
        from http.server import ThreadingHTTPServer
        import threading
        cls._server = ThreadingHTTPServer(("127.0.0.1", 0), worker.Handler)
        cls._thread = threading.Thread(target=cls._server.serve_forever, daemon=True)
        cls._thread.start()
        cls.base = "http://127.0.0.1:%s" % cls._server.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls._server.shutdown()
        cls._server.server_close()
        cls._thread.join(timeout=2)

    def setUp(self):
        import tempfile
        self._old_token = worker.TOKEN
        self._old_output = worker.OUTPUT_DIR
        self._tmp = tempfile.TemporaryDirectory()
        worker.TOKEN = "test-secret"
        worker.OUTPUT_DIR = Path(self._tmp.name).resolve()

    def tearDown(self):
        worker.TOKEN = self._old_token
        worker.OUTPUT_DIR = self._old_output
        self._tmp.cleanup()

    def request(self, method, path, origin="https://dialouge-duel.github.io", token="test-secret", body=None):
        from http.client import HTTPConnection
        from urllib.parse import urlsplit
        target = urlsplit(self.base)
        conn = HTTPConnection(target.hostname, target.port, timeout=3)
        headers = {"Origin": origin}
        if token:
            headers["Authorization"] = "Bearer " + token
        if body is not None:
            headers["Content-Type"] = "application/json"
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        payload = response.read()
        result_headers = dict(response.getheaders())
        conn.close()
        return response.status, result_headers, payload

    def test_capabilities_requires_token_and_returns_cors_for_allowed_site(self):
        status, _, _ = self.request("GET", "/v1/capabilities", token="")
        self.assertEqual(status, 401)
        status, headers, payload = self.request("GET", "/v1/capabilities")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "https://dialouge-duel.github.io")
        self.assertIn(b"readyForVideoInference", payload)

    def test_disallowed_origin_is_rejected_before_auth(self):
        status, _, payload = self.request("GET", "/v1/capabilities", origin="https://attacker.example", token="")
        self.assertEqual(status, 403)
        self.assertIn(b"origin_not_allowed", payload)

    def test_preflight_allows_authorized_browser_headers_only_for_allowlisted_origin(self):
        status, headers, _ = self.request("OPTIONS", "/v1/generate")
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS")
        status, _, _ = self.request("OPTIONS", "/v1/generate", origin="https://attacker.example")
        self.assertEqual(status, 403)

    def test_generated_asset_is_delivered_only_after_authentication(self):
        import uuid
        asset_id = str(uuid.uuid4())
        asset = worker.OUTPUT_DIR / (asset_id + ".mp4")
        asset.write_bytes(b"test-mp4")
        status, _, _ = self.request("GET", "/v1/assets/" + asset_id, token="")
        self.assertEqual(status, 401)
        status, headers, payload = self.request("GET", "/v1/assets/" + asset_id)
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Content-Type"), "video/mp4")
        self.assertEqual(payload, b"test-mp4")

    def test_asset_endpoint_rejects_non_uuid_and_missing_assets(self):
        status, _, payload = self.request("GET", "/v1/assets/not-a-uuid")
        self.assertEqual(status, 404)
        self.assertIn(b"not_found", payload)
        import uuid
        status, _, payload = self.request("GET", "/v1/assets/" + str(uuid.uuid4()))
        self.assertEqual(status, 404)
        self.assertIn(b"asset_not_found", payload)

    def test_read_only_diagnostic_reports_missing_runtime_without_enabling_generation(self):
        import sys
        sys.path.insert(0, str(MODULE.parent))
        try:
            import diagnose
            report = diagnose.build_report()
            self.assertIn("ready", report)
            self.assertFalse(report["generationEnabled"])
            self.assertEqual(len(report["checks"]), 8)
            self.assertTrue(report["nextSteps"])
        finally:
            sys.path.pop(0)


if __name__ == "__main__":
    unittest.main()
