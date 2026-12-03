#!/usr/bin/env python3
"""FramePilot local engine preflight agent. No generation or network calls are performed."""
from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"
PORT = int(os.environ.get("FRAMEPILOT_WORKER_PORT", "8790"))
TOKEN = os.environ.get("FRAMEPILOT_WORKER_TOKEN", "")
MODEL_PATH = os.environ.get("FRAMEPILOT_MODEL_PATH", "")


def probe() -> dict:
    result = {
        "worker": "framepilot-local-preflight",
        "version": "0.1.0",
        "generationEnabled": False,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "architecture": platform.machine(),
        "cpuCount": os.cpu_count(),
        "ramBytes": None,
        "gpu": {"detected": False, "name": None, "vramBytes": None, "source": None},
        "torch": {"installed": False, "version": None, "cudaAvailable": False},
        "model": {"configured": bool(MODEL_PATH), "pathExists": False, "bytes": None},
        "readyForVideoInference": False,
        "limitations": [
            "This agent only performs a local hardware/runtime preflight.",
            "No model weights are downloaded and no generation is performed.",
            "A compatible GPU and a separately verified model checkpoint are required."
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
            raw = subprocess.check_output(
                [nvidia_smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                text=True, stderr=subprocess.DEVNULL, timeout=4
            ).strip().splitlines()
            if raw:
                name, _, memory_mb = raw[0].partition(",")
                result["gpu"] = {
                    "detected": True, "name": name.strip(),
                    "vramBytes": int(memory_mb.strip()) * 1024 * 1024,
                    "source": "nvidia-smi"
                }
        except (subprocess.SubprocessError, ValueError, OSError):
            pass

    try:
        import torch  # optional; never installed automatically
        result["torch"] = {
            "installed": True,
            "version": str(torch.__version__),
            "cudaAvailable": bool(torch.cuda.is_available())
        }
        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            result["gpu"] = {
                "detected": True,
                "name": props.name,
                "vramBytes": int(props.total_memory),
                "source": "pytorch"
            }
    except ImportError:
        pass
    except Exception as exc:
        result["torch"]["probeError"] = type(exc).__name__

    if MODEL_PATH:
        path = Path(MODEL_PATH).expanduser()
        result["model"]["pathExists"] = path.is_file()
        if path.is_file():
            try:
                result["model"]["bytes"] = path.stat().st_size
            except OSError:
                pass

    # Initial TI2V-5B research target expects a high-memory GPU class.
    result["readyForVideoInference"] = bool(
        result["torch"]["cudaAvailable"]
        and result["gpu"]["vramBytes"]
        and result["gpu"]["vramBytes"] >= 24 * 1024**3
        and result["model"]["pathExists"]
    )
    return result


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: dict) -> None:
        encoded = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path not in ("/health", "/v1/capabilities"):
            return self._send(404, {"error": "not_found"})
        if not TOKEN or self.headers.get("Authorization") != "Bearer " + TOKEN:
            return self._send(401, {"error": "unauthorized"})
        if self.path == "/health":
            return self._send(200, {"ok": True, "generationEnabled": False})
        return self._send(200, probe())

    def do_POST(self):
        return self._send(503, {
            "error": "generation_disabled",
            "message": "This preflight build does not accept generation jobs."
        })

    def log_message(self, fmt, *args):
        print("FramePilot worker:", fmt % args)


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("Set FRAMEPILOT_WORKER_TOKEN to a long random secret before starting.")
    print(f"FramePilot local preflight listening on http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
