# FramePilot Local Engine Worker (Preflight)

This is a **local-only hardware and runtime diagnostic**, not a video generator.

## Run
- Python 3.10+; standard library only.
- Set `FRAMEPILOT_WORKER_TOKEN` to a long random secret.
- Optional: set `FRAMEPILOT_WORKER_PORT` (default 8790).
- Optional: set `FRAMEPILOT_MODEL_PATH` to an already-downloaded, legally usable model checkpoint file.
- Run `python worker.py`.

The service binds only to `127.0.0.1`; it is not exposed to the public internet. Requests require:
`Authorization: Bearer <your token>`

## Endpoints
- `GET /health` — local process health.
- `GET /v1/capabilities` — Python, CPU/RAM, NVIDIA GPU/VRAM, optional PyTorch/CUDA, and checkpoint presence.
- `POST /*` — deliberately returns `503 generation_disabled`.

## Safety and limitations
- No external API calls, telemetry, downloads, model installation or generation.
- PyTorch is optional and is never installed automatically.
- The initial Wan 2.2 TI2V-5B evaluation target is expected to need a GPU with around 24 GB VRAM. The readiness flag is only a coarse preflight, not a compatibility guarantee.
- A model checkpoint must be obtained separately after its exact license and usage terms are reviewed.
- This agent is not connected to the hosted FramePilot website yet. A browser website cannot silently start a process on a user's computer; a deliberate desktop/local-worker installation and secure pairing flow is required.
- Generation remains disabled until an actual model adapter, job lifecycle, asset handling and end-to-end tests are implemented.
