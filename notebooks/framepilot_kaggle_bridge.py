#!/usr/bin/env python3
"""Temporary Kaggle-to-FramePilot bridge for the already-loaded CogVideoX pipeline.

This is an on-demand development bridge, not a permanent or production service.
It keeps generated MP4s in the Kaggle session and exposes the exact routes used
by FramePilot's browser UI. Start only after loading the tested CogVideoX pipe.
"""
from __future__ import annotations

import json
import os
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

APP_ORIGIN = "https://dialouge-duel.github.io"
HOST = "0.0.0.0"
PORT = 8790
OUTPUT_DIR = Path("/kaggle/working/framepilot-worker-output")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

_PIPE = None
_TOKEN = os.environ.get("FRAMEPILOT_WORKER_TOKEN") or secrets.token_urlsafe(32)
_GENERATION_LOCK = threading.Lock()
_JOBS: dict[str, dict] = {}
_GPU = {"name": "Unknown", "vramBytes": 0}


def set_pipeline(pipe):
    """Attach the existing CogVideoXPipeline already loaded by the notebook."""
    global _PIPE, _GPU
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is not available in this session.")
    _PIPE = pipe
    props = torch.cuda.get_device_properties(0)
    _GPU = {"name": torch.cuda.get_device_name(0), "vramBytes": int(props.total_memory)}


def _json(handler, status: int, payload: dict):
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Access-Control-Allow-Origin", APP_ORIGIN)
    handler.send_header("Vary", "Origin")
    handler.end_headers()
    handler.wfile.write(body)


class Handler(BaseHTTPRequestHandler):
    server_version = "FramePilotCogVideoXBridge/0.1"

    def log_message(self, fmt, *args):
        # Avoid printing bearer tokens or request bodies in notebook output.
        print("[FramePilot bridge]", fmt % args)

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", APP_ORIGIN)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Max-Age", "600")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _authorized(self):
        supplied = self.headers.get("Authorization", "")
        return secrets.compare_digest(supplied, "Bearer " + _TOKEN)

    def _require_auth(self):
        if not self._authorized():
            _json(self, 401, {"error": "unauthorized", "message": "Worker pairing token is invalid."})
            return False
        return True

    def do_GET(self):
        if not self._require_auth():
            return
        path = urlparse(self.path).path
        if path == "/v1/capabilities":
            _json(self, 200, {
                "worker": "FramePilot CogVideoX Kaggle Bridge",
                "version": "0.1.0",
                "gpu": _GPU,
                "readyForVideoInference": _PIPE is not None,
                "generationEnabled": _PIPE is not None,
                "model": "CogVideoX-2B",
                "supportedAspectRatio": "3:2",
                "maxSeconds": 5,
                "temporarySession": True
            })
            return
        if path.startswith("/v1/download/"):
            job_id = path.rsplit("/", 1)[-1]
            job = _JOBS.get(job_id)
            if not job or not Path(job["path"]).is_file():
                _json(self, 404, {"error": "file_not_found", "message": "Generated clip is no longer available in this Kaggle session."})
                return
            file_path = Path(job["path"])
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(file_path.stat().st_size))
            self.send_header("Content-Disposition", 'attachment; filename="framepilot-' + job_id + '.mp4"')
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            with file_path.open("rb") as f:
                shutil.copyfileobj(f, self.wfile)
            return
        _json(self, 404, {"error": "not_found"})

    def do_POST(self):
        if not self._require_auth():
            return
        if urlparse(self.path).path != "/v1/generate":
            _json(self, 404, {"error": "not_found"})
            return
        if _PIPE is None:
            _json(self, 503, {"error": "model_not_ready"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 2 or length > 20000:
                raise ValueError("Invalid request size.")
            data = json.loads(self.rfile.read(length))
            prompt = data.get("prompt")
            seconds = data.get("seconds", 5)
            if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
                raise ValueError("Prompt must contain 1–12000 characters.")
            if isinstance(seconds, bool) or not isinstance(seconds, int) or not 1 <= seconds <= 5:
                raise ValueError("Duration must be between 1 and 5 seconds.")
        except Exception as exc:
            _json(self, 400, {"error": "invalid_request", "message": str(exc)})
            return

        if not _GENERATION_LOCK.acquire(blocking=False):
            _json(self, 429, {"error": "generation_busy", "message": "One clip is already generating. Please wait for it to finish."})
            return
        try:
            import torch
            from diffusers.utils import export_to_video
            job_id = uuid.uuid4().hex
            started = time.time()
            generator = torch.Generator(device="cuda").manual_seed(int(job_id[:8], 16))
            with torch.inference_mode():
                result = _PIPE(
                    prompt=prompt.strip(),
                    num_videos_per_prompt=1,
                    num_inference_steps=30,
                    num_frames=49,
                    guidance_scale=6,
                    generator=generator
                )
            frames = result.frames[0]
            raw = OUTPUT_DIR / (job_id + "-raw.mp4")
            final = OUTPUT_DIR / (job_id + ".mp4")
            export_to_video(frames, str(raw), fps=8)
            ffmpeg = shutil.which("ffmpeg")
            ffprobe = shutil.which("ffprobe")
            if not ffmpeg or not ffprobe:
                raise RuntimeError("ffmpeg and ffprobe must be installed in the Kaggle session.")
            encoded = subprocess.run(
                [ffmpeg, "-y", "-i", str(raw), "-t", str(seconds), "-an",
                 "-c:v", "libx264", "-pix_fmt", "yuv420p", str(final)],
                capture_output=True, text=True, timeout=180
            )
            raw.unlink(missing_ok=True)
            if encoded.returncode != 0 or not final.is_file():
                raise RuntimeError("MP4 encoding failed: " + (encoded.stderr or "")[-500:])
            probe = subprocess.run(
                [ffprobe, "-v", "error", "-select_streams", "v:0",
                 "-show_entries", "stream=width,height", "-show_entries", "format=duration",
                 "-of", "json", str(final)],
                capture_output=True, text=True, timeout=20, check=True
            )
            meta = json.loads(probe.stdout)
            stream = meta["streams"][0]
            duration = float(meta["format"]["duration"])
            if int(stream["width"]) != 720 or int(stream["height"]) != 480 or duration <= 0:
                raise RuntimeError("Generated MP4 failed 720x480 output validation.")
            _JOBS[job_id] = {"path": str(final), "created": time.time()}
            _json(self, 200, {
                "status": "succeeded",
                "requestId": job_id,
                "model": "CogVideoX-2B",
                "durationSeconds": round(duration, 3),
                "generationSeconds": round(time.time() - started, 1),
                "downloadUrl": "/v1/download/" + job_id,
                "width": 720,
                "height": 480,
                "fps": 8,
                "audio": False,
                "aspectRatio": "3:2"
            })
        except Exception as exc:
            _json(self, 500, {"error": "generation_failed", "message": str(exc)[:1000]})
        finally:
            _GENERATION_LOCK.release()


def start_server():
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread, _TOKEN


if __name__ == "__main__":
    raise SystemExit("Import this module from the Kaggle notebook, call set_pipeline(pipe), then start_server().")
