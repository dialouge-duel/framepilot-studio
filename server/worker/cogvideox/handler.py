#!/usr/bin/env python3
"""Experimental CogVideoX-2B Runpod adapter.

The model checkpoint is mounted separately. Importing this module or running
its validation mode never downloads weights or starts a GPU.
"""
from __future__ import annotations

import hashlib
import math
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from urllib.parse import urlparse


def safe_request_id(value: object) -> str:
    if value is None or value == "":
        return str(uuid.uuid4())
    if not isinstance(value, str) or len(value) > 128 or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value):
        raise ValueError("request_id_must_be_1_to_128_safe_characters")
    return value


def validate_input(value: dict) -> dict:
    if not isinstance(value, dict):
        raise ValueError("input_must_be_an_object")
    prompt = value.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
        raise ValueError("prompt_must_be_1_to_12000_characters")
    seconds = value.get("seconds", 5)
    if isinstance(seconds, bool) or not isinstance(seconds, int) or not 1 <= seconds <= 5:
        raise ValueError("seconds_must_be_an_integer_between_1_and_5")
    # CogVideoX-2B was validated at 720x480. Do not silently claim portrait
    # or square output until those dimensions have been independently tested.
    aspect = value.get("aspectRatio", "3:2")
    if aspect != "3:2":
        raise ValueError("cogvideox_2b_currently_supports_tested_3_2_output_only")
    return {
        "prompt": prompt.strip(),
        "seconds": seconds,
        "aspectRatio": "3:2",
        "requestId": safe_request_id(value.get("requestId")),
    }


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


def generate_frames(request: dict):
    import torch
    from diffusers import CogVideoXPipeline

    model_path = Path(required_env("FRAMEPILOT_COGVIDEOX_MODEL_PATH")).resolve()
    if not model_path.is_dir():
        raise RuntimeError("cogvideox_checkpoint_directory_missing")
    pipe = CogVideoXPipeline.from_pretrained(
        str(model_path), torch_dtype=torch.float16, use_safetensors=True,
        local_files_only=True,
    )
    pipe.enable_model_cpu_offload()
    pipe.vae.enable_slicing()
    pipe.vae.enable_tiling()
    torch.cuda.empty_cache()
    seed = int.from_bytes(hashlib.sha256(request["requestId"].encode("utf-8")).digest()[:4], "big")
    generator = torch.Generator(device="cuda").manual_seed(seed)
    with torch.inference_mode():
        result = pipe(
            prompt=request["prompt"],
            num_videos_per_prompt=1,
            num_inference_steps=30,
            num_frames=49,
            guidance_scale=6,
            generator=generator,
        )
    return result.frames[0]


def upload_output(path: Path, request: dict, actual_seconds: float) -> dict:
    import boto3
    endpoint = validate_s3_endpoint(required_env("FRAMEPILOT_S3_ENDPOINT"))
    bucket = required_env("FRAMEPILOT_S3_BUCKET")
    s3 = boto3.client(
        "s3", endpoint_url=endpoint,
        region_name=os.environ.get("FRAMEPILOT_S3_REGION", "us-east-1"),
        aws_access_key_id=required_env("FRAMEPILOT_S3_ACCESS_KEY"),
        aws_secret_access_key=required_env("FRAMEPILOT_S3_SECRET_KEY"),
    )
    object_key = "framepilot/outputs/" + str(uuid.uuid4()) + ".mp4"
    s3.upload_file(str(path), bucket, object_key, ExtraArgs={"ContentType": "video/mp4"})
    ttl = max(300, min(int(os.environ.get("FRAMEPILOT_DOWNLOAD_TTL_SECONDS", "3600")), 86400))
    url = s3.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": object_key, "ResponseContentType": "video/mp4"},
        ExpiresIn=ttl,
    )
    return {
        "status": "succeeded",
        "requestId": request["requestId"],
        "model": "CogVideoX-2B",
        "durationSeconds": round(actual_seconds, 3),
        "creditsTarget": math.ceil(actual_seconds),
        "width": 720,
        "height": 480,
        "fps": 8,
        "audio": False,
        "aspectRatio": "3:2",
        "storage": {"bucket": bucket, "key": object_key},
        "downloadUrl": url,
        "downloadUrlExpiresInSeconds": ttl,
    }


def validate_video_metadata(metadata: dict, requested_seconds: int) -> float:
    if not isinstance(metadata, dict) or not metadata.get("streams") or not metadata.get("format"):
        raise RuntimeError("cogvideox_output_probe_failed")
    stream = metadata["streams"][0]
    try:
        width = int(stream.get("width", 0))
        height = int(stream.get("height", 0))
        actual = float(metadata["format"]["duration"])
    except (TypeError, ValueError, KeyError):
        raise RuntimeError("cogvideox_output_probe_failed") from None
    if width != 720 or height != 480 or not math.isfinite(actual) or actual <= 0 or actual > requested_seconds + 0.15:
        raise RuntimeError("cogvideox_output_validation_failed")
    return actual


def run_generation(job_input: dict) -> dict:
    request = validate_input(job_input)
    ffmpeg = os.environ.get("FFMPEG_PATH", "ffmpeg")
    ffprobe = os.environ.get("FFPROBE_PATH", "ffprobe")
    if not shutil.which(ffmpeg) or not shutil.which(ffprobe):
        raise RuntimeError("ffmpeg_and_ffprobe_required")
    frames = generate_frames(request)
    from diffusers.utils import export_to_video

    with tempfile.TemporaryDirectory(prefix="framepilot-cogvideo-") as temp:
        raw_path = Path(temp) / "raw.mp4"
        final_path = Path(temp) / "final.mp4"
        export_to_video(frames, str(raw_path), fps=8)
        completed = subprocess.run(
            [ffmpeg, "-y", "-i", str(raw_path), "-t", str(request["seconds"]),
             "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(final_path)],
            capture_output=True, text=True, timeout=180, check=False,
        )
        if completed.returncode != 0 or not final_path.is_file():
            raise RuntimeError("cogvideox_encode_failed:" + (completed.stderr or "")[-1000:])
        probe = subprocess.run(
            [ffprobe, "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height,r_frame_rate",
             "-show_entries", "format=duration",
             "-of", "json", str(final_path)],
            capture_output=True, text=True, timeout=20, check=True,
        )
        import json
        metadata = json.loads(probe.stdout)
        actual = validate_video_metadata(metadata, request["seconds"])
        return upload_output(final_path, request, actual)


def handler(job: dict) -> dict:
    return run_generation((job or {}).get("input", {}))


if __name__ == "__main__":
    import json
    import sys
    if len(sys.argv) == 2 and sys.argv[1] == "--validate-example":
        print(json.dumps(validate_input({
            "prompt": "A cinematic boat crossing a calm lake at sunrise",
            "seconds": 5, "aspectRatio": "3:2",
        }), indent=2))
    else:
        raise SystemExit("Import handler through Runpod; use --validate-example for a hardware-free check.")
