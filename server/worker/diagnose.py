#!/usr/bin/env python3
"""Human-readable, read-only preflight for the FramePilot local video worker."""
from __future__ import annotations

import json
import sys

import worker


def build_report() -> dict:
    caps = worker.probe()
    gpu = caps["gpu"]
    model = caps["model"]
    runtime = caps["wanRuntime"]
    checks = [
        ("Python", True, caps["python"]),
        ("NVIDIA GPU", bool(gpu["detected"]), gpu["name"] or "Not detected"),
        ("GPU memory", bool(gpu["vramBytes"] and gpu["vramBytes"] >= 24 * 1024**3),
         "%.1f GB" % (gpu["vramBytes"] / 1024**3) if gpu["vramBytes"] else "Unknown; 24 GB required"),
        ("PyTorch CUDA", bool(caps["torch"]["cudaAvailable"]), caps["torch"]["version"] or "CUDA-enabled PyTorch not detected"),
        ("Wan checkpoint", bool(model["pathExists"]), "Present" if model["pathExists"] else "Not configured or not found"),
        ("Wan generate.py", bool(runtime["entrypointExists"]), "Present" if runtime["entrypointExists"] else "Not configured or not found"),
        ("FFmpeg", bool(runtime["ffmpeg"]), "Available" if runtime["ffmpeg"] else "Not found"),
        ("FFprobe", bool(runtime["ffprobe"]), "Available" if runtime["ffprobe"] else "Not found"),
    ]
    return {
        "ready": bool(caps["readyForVideoInference"]),
        "generationEnabled": bool(caps["generationEnabled"]),
        "checks": [{"name": name, "passed": passed, "detail": detail} for name, passed, detail in checks],
        "nextSteps": [] if caps["readyForVideoInference"] else [
            "Use Linux with an NVIDIA CUDA GPU and at least 24 GB VRAM.",
            "Install the official Wan 2.2 runtime and its dependencies by following upstream instructions.",
            "Place the TI2V-5B checkpoint on this computer and configure FRAMEPILOT_MODEL_PATH.",
            "Configure FRAMEPILOT_WAN_REPO, then install FFmpeg and FFprobe.",
            "Run this diagnostic again. Generation remains off until explicitly enabled."
        ],
        "limitations": caps["limitations"],
    }


def main() -> int:
    report = build_report()
    for check in report["checks"]:
        mark = "PASS" if check["passed"] else "NEEDS ATTENTION"
        print("[%s] %s — %s" % (mark, check["name"], check["detail"]))
    print("\nVideo runtime ready: %s" % ("YES" if report["ready"] else "NO"))
    print("Generation enabled: %s" % ("YES" if report["generationEnabled"] else "NO"))
    if report["nextSteps"]:
        print("\nNext steps:")
        for step in report["nextSteps"]:
            print("- " + step)
    return 0 if report["ready"] else 2


if __name__ == "__main__":
    sys.exit(main())
