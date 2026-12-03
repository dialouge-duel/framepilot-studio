# FramePilot Local Engine Worker

This is FramePilot's local inference worker. It owns the job boundary and invokes the official Wan 2.2 TI2V-5B inference entrypoint as a local process. It does not call a hosted generation API.

## Safe default

Generation is **off** unless \`FRAMEPILOT_ENABLE_GENERATION=true\` is explicitly set. The worker binds only to \`127.0.0.1\`, requires a bearer token, never downloads weights, and never installs Python packages automatically.

## Runtime requirements

- Linux with NVIDIA CUDA GPU, at least 24 GB VRAM for the upstream single-GPU recipe
- Python 3.10+ and the official Wan 2.2 repository with its dependencies installed
- Wan-AI/Wan2.2-TI2V-5B checkpoint directory already present
- \`ffmpeg\` and \`ffprobe\`
- The exact upstream model/code licenses must be reviewed before commercial use

Official upstream inference uses \`generate.py --task ti2v-5B\`, \`--ckpt_dir\`, \`--prompt\`, optional \`--image\`, \`--frame_num\`, and \`--save_file\`. The upstream single-GPU recipe uses model offload, dtype conversion and CPU T5 to reduce VRAM. See https://github.com/Wan-Video/Wan2.2 and https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B.

## Check a computer before setup

Run `python diagnose.py` from this folder. This read-only check reports Python, NVIDIA GPU/VRAM, CUDA-enabled PyTorch, checkpoint path, Wan runtime entrypoint, FFmpeg and FFprobe status. It does not install packages, download model weights, enable generation or change system settings. Exit code `0` means the runtime prerequisites pass; exit code `2` means one or more checks still need attention.

## Configure and start

Set these environment variables in the local shell/service:

- \`FRAMEPILOT_WORKER_TOKEN\`: long random secret (required)
- \`FRAMEPILOT_WAN_REPO\`: path to the official Wan2.2 repository clone
- \`FRAMEPILOT_MODEL_PATH\`: path to the already-present TI2V-5B checkpoint directory
- \`FRAMEPILOT_ENABLE_GENERATION=true\`: explicit local opt-in after reviewing hardware, model license and runtime setup
- Optional: \`FRAMEPILOT_INPUT_DIR\` (default \`./inputs\`), \`FRAMEPILOT_OUTPUT_DIR\` (default \`./outputs\`), \`FRAMEPILOT_WAN_SIZE\` (default \`704*1280\`), \`FRAMEPILOT_GENERATION_TIMEOUT\` (default 1800 seconds), \`FRAMEPILOT_WORKER_PORT\` (default 8790)

Start with \`python worker.py\`.

## API

Every request needs \`Authorization: Bearer <FRAMEPILOT_WORKER_TOKEN>\`.

- \`GET /health\`
- \`GET /v1/capabilities\`
- \`POST /v1/generate\` with JSON \`{"prompt":"...","seconds":5,"imagePath":"/absolute/path/inside/input-dir/reference.png"}\`

The initial model produces a native 121-frame (five-second at 24 fps) clip. The worker trims to a requested final duration from 1 to 5 seconds and probes the encoded result before returning success. Thus 1 credit/second is applied to the final output duration, not the raw model window. Image inputs must already exist inside the configured input directory.

The worker runs one generation at a time and rejects concurrent work with \`409 worker_busy\`. It uses argument arrays (never a shell), bounded request bodies, bounded runtime, path confinement for reference images, and deletes partial outputs on failure.

## Browser pairing and scene handoff

The FramePilot AI Create tab can connect to this worker at `http://127.0.0.1:8790` using the bearer token configured in the worker environment. The browser stores the token in session storage only. The worker accepts browser requests only from the official GitHub Pages origin and a small localhost development allowlist, responds to CORS/private-network preflight, and still requires bearer authorization. Do not expose the worker on a LAN or public interface.

After a successful connection, AI Create can submit one video scene (1–5 seconds), download the generated MP4 through the authenticated asset endpoint, and save it into the project's browser media store for the local editor. Wan 2.2 TI2V-5B currently renders a native five-second window; shorter requests are trimmed. Scene durations longer than five seconds produce a five-second generated source clip that the editor can loop/hold according to its timeline.

## Important current boundary

This is a local-compute beta, not universal hosted generation. The worker must already be installed and running on the same computer, with model weights, dependencies, CUDA GPU, FFmpeg and FFprobe. A compatible NVIDIA GPU with at least 24 GB VRAM is required by this initial readiness check. Browser private-network permissions can vary by browser/version. No backend job persistence, user account, credit ledger, billing, remote GPU pool, image generation or voice generation is connected. Do not market generation as available to all visitors; it works only when a user's own local worker is correctly configured and passes the readiness check.
