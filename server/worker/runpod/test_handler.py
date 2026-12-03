import importlib.util
import unittest
from pathlib import Path

MODULE = Path(__file__).with_name("handler.py")
SPEC = importlib.util.spec_from_file_location("framepilot_runpod_handler", MODULE)
worker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(worker)


class RequestValidationTests(unittest.TestCase):
    def test_valid_request_is_normalized(self):
        result = worker.validate_input({"prompt": "  Cinematic rain  ", "seconds": 4, "aspectRatio": "16:9"})
        self.assertEqual(result["prompt"], "Cinematic rain")
        self.assertEqual(result["seconds"], 4.0)
        self.assertEqual(result["aspectRatio"], "16:9")
        self.assertTrue(result["requestId"])

    def test_rejects_blank_or_oversized_prompt(self):
        for prompt in (" ", "x" * 12001):
            with self.assertRaises(ValueError):
                worker.validate_input({"prompt": prompt})

    def test_rejects_duration_outside_model_window_and_bool(self):
        for seconds in (0, 6, True, -1, 1.5, float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                worker.validate_input({"prompt": "valid", "seconds": seconds})

    def test_rejects_unsafe_request_id(self):
        for request_id in ("../escape", "contains spaces", "x" * 129, 123):
            with self.assertRaisesRegex(ValueError, "request_id"):
                worker.validate_input({"prompt": "valid", "requestId": request_id})

    def test_rejects_unknown_aspect_ratio(self):
        with self.assertRaisesRegex(ValueError, "unsupported_aspect_ratio"):
            worker.validate_input({"prompt": "valid", "aspectRatio": "4:3"})

    def test_storage_endpoint_requires_https(self):
        self.assertEqual(worker.validate_s3_endpoint("https://storage.example/"), "https://storage.example")
        for endpoint in ("http://storage.example", "not-a-url", ""):
            with self.assertRaises(RuntimeError):
                worker.validate_s3_endpoint(endpoint)


if __name__ == "__main__":
    unittest.main()
