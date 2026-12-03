#!/usr/bin/env python3
"""FramePilot local worker: hardware preflight plus opt-in Wan 2.2 TI2V-5B runner."""
from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"
PORT = int(os.environ.get("FRAMEPILOT_WORKER_PORT", "8790"))
TOKEN = os.environ.get("FRAMEPILOT_WORKER_TOKEN", "")
MODEL_PATH = os.environ.get("FRAMEPILOT_MODEL_PATH", "")
WAN_REPO = Path(os.environ.get("FRAMEPILOT_WAN_REPO", "")).expanduser()
INPUT_DIR = Path(os.environ.get("FRAMEPILOT_INPUT_DIR", "./inputs")).expanduser().resolve()
OUTPUT_DIR = Path(os.environ.get("FRAMEPILOT_OUTPUT_DIR", "./outputs")).expanduser().resolve()
ENABLE_GENERATION = os.environ.get("FRAMEPILOT_ENABLE_GENERATION", "false").lower() == "true"
MAX_GENERATION_SECONDS = int(os.environ.get("FRAMEPILOT_GENERATION_TIMEOUT", "1800"))
GENERATION_LOCK = threading.Lock()
MAX_BODY = 32 * 1024
ALLOWED_ORIGINS = {"https://dialouge-duel.github.io", "http://localhost:8000", "http://127.0.0.1:8000"}


def probe() -> dict:
    result = {
        "worker": "framepilot-local-engine",
        "version": "0.2.0",
        "generationEnabled": False,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "architecture": platform.machine(),
        "cpuCount": os.cpu_count(),
        "ramBytes": None,
        "gpu": {"detected": False, "name": None, "vramBytes": None, "source": None},
        "torch": {"installed": False, "version": None, "cudaAvailable": False},
        "model": {"configured": bool(MODEL_PATH), "pathExists": False, "bytes": None},
        "wanRuntime": {"configured": bool(WAN_REPO), "entrypointExists": False, "ffmpeg": bool(shutil.which("ffmpeg")), "ffprobe": bool(shutil.which("ffprobe"))},
        "readyForVideoInference": False,
        "limitations": [
            "The worker runs only on the same computer and binds to 127.0.0.1.",
            "No model weights are downloaded automatically.",
            "Initial Wan 2.2 TI2V-5B generation is fixed to a native five-second, 121-frame window; shorter requested clips are trimmed after generation."
        ],
    }
    try:
        if hasattr(os, "sysconf"):
            result["ramBytes"] = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (ValueError, OSError, AttributeError):
        pass
    nvidia_smi = shutil.which("nvidia-smi")
    if nvidia_smi:
        try:
            raw = subprocess.check_output([nvidia_smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], text=True, stderr=subprocess.DEVNULL, timeout=4).strip().splitlines()
            if raw:
                name, _, memory_mb = raw[0].partition(",")
                result["gpu"] = {"detected": True, "name": name.strip(), "vramBytes": int(memory_mb.strip()) * 1024 * 1024, "source": "nvidia-smi"}
        except (subprocess.SubprocessError, ValueError, OSError):
            pass
    try:
        import torch
        result["torch"] = {"installed": True, "version": str(torch.__version__), "cudaAvailable": bool(torch.cuda.is_available())}
        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            result["gpu"] = {"detected": True, "name": props.name, "vramBytes": int(props.total_memory), "source": "pytorch"}
    except ImportError:
        pass
    except Exception as exc:
        result["torch"]["probeError"] = type(exc).__name__
    if MODEL_PATH:
        model = Path(MODEL_PATH).expanduser()
        result["model"]["pathExists"] = model.is_dir()
        if model.is_dir():
            result["model"]["bytes"] = sum(p.stat().st_size for p in model.rglob("*") if p.is_file())
    if WAN_REPO:
        result["wanRuntime"]["entrypointExists"] = (WAN_REPO / "generate.py").is_file()
    result["readyForVideoInference"] = bool(
        result["torch"]["cudaAvailable"] and result["gpu"]["vramBytes"]
        and result["gpu"]["vramBytes"] >= 24 * 1024**3
        and result["model"]["pathExists"] and result["wanRuntime"]["entrypointExists"]
        and result["wanRuntime"]["ffmpeg"] and result["wanRuntime"]["ffprobe"]
    )
    result["generationEnabled"] = bool(ENABLE_GENERATION and result["readyForVideoInference"])
    return result


def _inside(path: Path, parent: Path) -> bool:
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def generate_video(payload: dict) -> dict:
    if not ENABLE_GENERATION:
        raise RuntimeError("generation_disabled")
    caps = probe()
    if not caps["readyForVideoInference"]:
        raise RuntimeError("runtime_not_ready")
    prompt = payload.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
        raise ValueError("prompt_must_be_1_to_12000_characters")
    seconds = payload.get("seconds", 5)
    if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or seconds < 1 or seconds > 5:
        raise ValueError("Wan 2.2 TI2V-5B worker currently accepts final durations from 1 to 5 seconds.")
    image_value = payload.get("imagePath")
    image_path = None
    if image_value:
        image_path = Path(str(image_value)).expanduser().resolve()
        if not _inside(image_path, INPUT_DIR) or not image_path.is_file():
            raise ValueError("imagePath must be an existing file inside FRAMEPILOT_INPUT_DIR")
    if not GENERATION_LOCK.acquire(blocking=False):
        raise RuntimeError("worker_busy")
    job_id = str(uuid.uuid4())
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    raw_path = OUTPUT_DIR / (job_id + "-raw.mp4")
    final_path = OUTPUT_DIR / (job_id + ".mp4")
    try:
        command = [
            sys.executable, str(WAN_REPO / "generate.py"),
            "--task", "ti2v-5B",
            "--size", os.environ.get("FRAMEPILOT_WAN_SIZE", "704*1280"),
            "--ckpt_dir", str(Path(MODEL_PATH).expanduser().resolve()),
            "--offload_model", "True", "--convert_model_dtype", "--t5_cpu",
            "--frame_num", "121", "--save_file", str(raw_path),
            "--prompt", prompt.strip(),
        ]
        if image_path:
            command.extend(["--image", str(image_path)])
        completed = subprocess.run(
            command, cwd=str(WAN_REPO), capture_output=True, text=True,
            timeout=MAX_GENERATION_SECONDS, check=False, shell=False
        )
        if completed.returncode != 0 or not raw_path.is_file():
            detail = (completed.stderr or completed.stdout or "Wan runtime failed")[-3000:]
            raise RuntimeError("wan_generation_failed: " + detail)
        subprocess.run(
            [shutil.which("ffmpeg"), "-y", "-i", str(raw_path), "-t", str(float(seconds)), "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(final_path)],
            capture_output=True, text=True, timeout=180, check=True
        )
        probe_result = subprocess.run(
            [shutil.which("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(final_path)],
            capture_output=True, text=True, timeout=20, check=True
        )
        actual_seconds = float(probe_result.stdout.strip())
        if not final_path.is_file() or actual_seconds <= 0 or actual_seconds > float(seconds) + 0.15:
            raise RuntimeError("output_validation_failed")
        raw_path.unlink(missing_ok=True)
        return {"jobId": job_id, "status": "succeeded", "downloadUrl": "/v1/assets/" + job_id, "durationSeconds": round(actual_seconds, 3), "creditsTarget": int(__import__("math").ceil(actual_seconds)), "model": "Wan2.2-TI2V-5B"}
    except Exception:
        raw_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise
    finally:
        GENERATION_LOCK.release()


class Handler(BaseHTTPRequestHandler):
    def _origin_allowed(self) -> bool:
        return self.headers.get("Origin", "") in ALLOWED_ORIGINS

    def _cors(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def _send(self, status: int, body: dict) -> None:
        encoded = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(encoded)

    def do_OPTIONS(self):
        if not self._origin_allowed():
            return self._send(403, {"error": "origin_not_allowed"})
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _require_origin(self) -> bool:
        if not self._origin_allowed():
            self._send(403, {"error": "origin_not_allowed"})
            return False
        return True

    def _authorized(self) -> bool:
        return bool(TOKEN) and self.headers.get("Authorization") == "Bearer " + TOKEN

    def do_GET(self):
        if not self._require_origin():
            return
        if not self._authorized():
            return self._send(401, {"error": "unauthorized"})
        if self.path in ("/health", "/v1/capabilities"):
            if self.path == "/health":
                return self._send(200, {"ok": True, "generationEnabled": probe()["generationEnabled"]})
            return self._send(200, probe())
        if self.path.startswith("/v1/assets/"):
            asset_id = self.path.rsplit("/", 1)[-1]
            try:
                uuid.UUID(asset_id)
            except ValueError:
                return self._send(404, {"error": "not_found"})
            asset = (OUTPUT_DIR / (asset_id + ".mp4")).resolve()
            if not _inside(asset, OUTPUT_DIR) or not asset.is_file():
                return self._send(404, {"error": "asset_not_found"})
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(asset.stat().st_size))
            self.send_header("Content-Disposition", 'attachment; filename="framepilot-' + asset_id + '.mp4"')
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            with asset.open("rb") as stream:
                shutil.copyfileobj(stream, self.wfile)
            return
        return self._send(404, {"error": "not_found"})

    def do_POST(self):
        if not self._require_origin():
            return
        if self.path != "/v1/generate":
            return self._send(404, {"error": "not_found"})
        if not self._authorized():
            return self._send(401, {"error": "unauthorized"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > MAX_BODY:
                return self._send(413, {"error": "invalid_request_size"})
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                return self._send(400, {"error": "invalid_json_object"})
            result = generate_video(payload)
            return self._send(200, result)
        except ValueError as exc:
            return self._send(400, {"error": "invalid_request", "message": str(exc)})
        except RuntimeError as exc:
            message = str(exc)
            status = 409 if message == "worker_busy" else 503
            return self._send(status, {"error": message.split(":")[0], "message": message[-3000:]})
        except subprocess.TimeoutExpired:
            return self._send(504, {"error": "generation_timeout"})
        except Exception as exc:
            return self._send(500, {"error": "generation_failed", "message": type(exc).__name__})

    def log_message(self, fmt, *args):
        print("FramePilot worker:", fmt % args)


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("Set FRAMEPILOT_WORKER_TOKEN to a long random secret before starting.")
    print(f"FramePilot local engine listening on http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
