#!/usr/bin/env python3
"""Runpod Serverless adapter for FramePilot's Wan 2.2 video worker.

No model downloads occur here. Mount model weights and configure private S3
storage through provider-side secrets before deploying.
"""
from __future__ import annotations

import math
import os
import re
import subprocess
import tempfile
import uuid
from pathlib import Path
from urllib.parse import urlparse


def validate_input(value: dict) -> dict:
    if not isinstance(value, dict):
        raise ValueError("input_must_be_an_object")
    prompt = value.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
        raise ValueError("prompt_must_be_1_to_12000_characters")
    seconds = value.get("seconds", 5)
    if isinstance(seconds, bool) or not isinstance(seconds, int) or not 1 <= seconds <= 5:
        raise ValueError("seconds_must_be_an_integer_between_1_and_5")
    aspect = value.get("aspectRatio", "9:16")
    if aspect not in ("9:16", "16:9", "1:1"):
        raise ValueError("unsupported_aspect_ratio")
    return {
        "prompt": prompt.strip(),
        "seconds": float(seconds),
        "aspectRatio": aspect,
        "requestId": safe_request_id(value.get("requestId")),
    }


def safe_request_id(value: object) -> str:
    """Accept only bounded opaque IDs; never pass caller-controlled paths or whitespace."""
    if value is None or value == "":
        return str(uuid.uuid4())
    if not isinstance(value, str) or len(value) > 128 or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value):
        raise ValueError("request_id_must_be_1_to_128_safe_characters")
    return value


def required_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError("missing_configuration:" + name)
    return value


def validate_s3_endpoint(endpoint: str) -> str:
    parsed = urlparse(endpoint)
    if parsed.scheme != "https" or not parsed.netloc:
        raise RuntimeError("FRAMEPILOT_S3_ENDPOINT_must_be_https")
    return endpoint.rstrip("/")


def run_generation(job_input: dict) -> dict:
    request = validate_input(job_input)
    wan_repo = Path(required_env("FRAMEPILOT_WAN_REPO")).resolve()
    model_path = Path(required_env("FRAMEPILOT_MODEL_PATH")).resolve()
    entrypoint = wan_repo / "generate.py"
    ffmpeg = os.environ.get("FFMPEG_PATH", "ffmpeg")
    ffprobe = os.environ.get("FFPROBE_PATH", "ffprobe")
    if not entrypoint.is_file() or not model_path.is_dir():
        raise RuntimeError("wan_runtime_or_checkpoint_missing")
    if not shutil_which(ffmpeg) or not shutil_which(ffprobe):
        raise RuntimeError("ffmpeg_and_ffprobe_required")

    with tempfile.TemporaryDirectory(prefix="framepilot-") as temp:
        raw_path = Path(temp) / "raw.mp4"
        final_path = Path(temp) / "final.mp4"
        size = {"9:16": "704*1280", "16:9": "1280*704", "1:1": "960*960"}[request["aspectRatio"]]
        command = [
            os.environ.get("PYTHON", "python"), str(entrypoint),
            "--task", "ti2v-5B", "--size", size,
            "--ckpt_dir", str(model_path), "--offload_model", "True",
            "--convert_model_dtype", "--t5_cpu", "--frame_num", "121",
            "--save_file", str(raw_path), "--prompt", request["prompt"],
        ]
        timeout = max(60, min(int(os.environ.get("FRAMEPILOT_GENERATION_TIMEOUT", "1800")), 3600))
        completed = subprocess.run(command, cwd=str(wan_repo), capture_output=True, text=True, timeout=timeout, check=False)
        if completed.returncode != 0 or not raw_path.is_file():
            raise RuntimeError("wan_generation_failed:" + (completed.stderr or completed.stdout or "no_output")[-1500:])
        subprocess.run(
            [ffmpeg, "-y", "-i", str(raw_path), "-t", str(request["seconds"]), "-an",
             "-c:v", "libx264", "-pix_fmt", "yuv420p", str(final_path)],
            capture_output=True, text=True, timeout=180, check=True,
        )
        probe = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(final_path)],
            capture_output=True, text=True, timeout=20, check=True,
        )
        actual_seconds = float(probe.stdout.strip())
        if not final_path.is_file() or actual_seconds <= 0 or actual_seconds > request["seconds"] + 0.15:
            raise RuntimeError("output_validation_failed")
        return upload_output(final_path, request, actual_seconds)


def shutil_which(command: str) -> str | None:
    import shutil
    return shutil.which(command)


def upload_output(path: Path, request: dict, actual_seconds: float) -> dict:
    import boto3
    endpoint = validate_s3_endpoint(required_env("FRAMEPILOT_S3_ENDPOINT"))
    bucket = required_env("FRAMEPILOT_S3_BUCKET")
    region = os.environ.get("FRAMEPILOT_S3_REGION", "us-east-1")
    s3 = boto3.client(
        "s3", endpoint_url=endpoint, region_name=region,
        aws_access_key_id=required_env("FRAMEPILOT_S3_ACCESS_KEY"),
        aws_secret_access_key=required_env("FRAMEPILOT_S3_SECRET_KEY"),
    )
    object_key = "framepilot/outputs/" + str(uuid.uuid4()) + ".mp4"
    s3.upload_file(str(path), bucket, object_key, ExtraArgs={"ContentType": "video/mp4"})
    ttl = max(300, min(int(os.environ.get("FRAMEPILOT_DOWNLOAD_TTL_SECONDS", "3600")), 86400))
    url = s3.generate_presigned_url(
        "get_object", Params={"Bucket": bucket, "Key": object_key, "ResponseContentType": "video/mp4"},
        ExpiresIn=ttl,
    )
    return {
        "status": "succeeded",
        "requestId": request["requestId"],
        "model": "Wan2.2-TI2V-5B",
        "durationSeconds": round(actual_seconds, 3),
        "creditsTarget": math.ceil(actual_seconds),
        "storage": {"bucket": bucket, "key": object_key},
        "downloadUrl": url,
        "downloadUrlExpiresInSeconds": ttl,
    }


def handler(job: dict) -> dict:
    """Runpod Serverless entrypoint."""
    job_input = (job or {}).get("input", {})
    return run_generation(job_input)


if __name__ == "__main__":
    # Local validation mode does not execute inference.
    import json
    import sys
    if len(sys.argv) == 2 and sys.argv[1] == "--validate-example":
        print(json.dumps(validate_input({
            "prompt": "A cinematic sunrise over a coastal city",
            "seconds": 5, "aspectRatio": "9:16",
        }), indent=2))
    else:
        raise SystemExit("Import handler through Runpod; use --validate-example for a hardware-free check.")
