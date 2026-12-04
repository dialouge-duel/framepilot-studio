import importlib.util
import unittest
from pathlib import Path

MODULE = Path(__file__).with_name("handler.py")
SPEC = importlib.util.spec_from_file_location("framepilot_cogvideox_handler", MODULE)
worker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(worker)


class RequestValidationTests(unittest.TestCase):
    def test_valid_request_is_normalized(self):
        result = worker.validate_input({"prompt": "  A boat at sunrise  ", "seconds": 4, "aspectRatio": "3:2"})
        self.assertEqual(result["prompt"], "A boat at sunrise")
        self.assertEqual(result["seconds"], 4)
        self.assertEqual(result["aspectRatio"], "3:2")
        self.assertTrue(result["requestId"])

    def test_rejects_invalid_prompts_and_durations(self):
        for prompt in (" ", "x" * 12001, None):
            with self.assertRaises(ValueError):
                worker.validate_input({"prompt": prompt})
        for seconds in (0, 6, True, -1, 1.5):
            with self.assertRaises(ValueError):
                worker.validate_input({"prompt": "valid", "seconds": seconds})

    def test_rejects_unvalidated_aspect_ratios(self):
        for ratio in ("9:16", "16:9", "1:1", "4:3"):
            with self.assertRaisesRegex(ValueError, "tested_3_2"):
                worker.validate_input({"prompt": "valid", "aspectRatio": ratio})

    def test_rejects_unsafe_request_ids(self):
        for value in ("../escape", "has spaces", "x" * 129, 42):
            with self.assertRaisesRegex(ValueError, "request_id"):
                worker.validate_input({"prompt": "valid", "requestId": value})

    def test_video_metadata_must_match_tested_profile_and_requested_duration(self):
        good = {"streams": [{"width": 720, "height": 480}], "format": {"duration": "4.875"}}
        self.assertEqual(worker.validate_video_metadata(good, 5), 4.875)
        invalid = [
            {"streams": [{"width": 1280, "height": 720}], "format": {"duration": "4.0"}},
            {"streams": [{"width": 720, "height": 480}], "format": {"duration": "0"}},
            {"streams": [{"width": 720, "height": 480}], "format": {"duration": "6.0"}},
            {"streams": [], "format": {"duration": "4.0"}},
            {"streams": [{"width": 720, "height": 480}], "format": {"duration": "nan"}},
        ]
        for metadata in invalid:
            with self.assertRaises(RuntimeError):
                worker.validate_video_metadata(metadata, 5)

    def test_storage_endpoint_requires_https(self):
        self.assertEqual(worker.validate_s3_endpoint("https://storage.example/"), "https://storage.example")
        for endpoint in ("http://storage.example", "invalid", ""):
            with self.assertRaises(RuntimeError):
                worker.validate_s3_endpoint(endpoint)


if __name__ == "__main__":
    unittest.main()
