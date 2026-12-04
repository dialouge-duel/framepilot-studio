# FramePilot CogVideoX-2B Experimental Worker

This is a FramePilot-owned Runpod Serverless worker adapter for the CogVideoX-2B checkpoint that was manually tested in a free Kaggle T4 session. It is **experimental and not deployed**. It does not create an endpoint, download model weights, activate a GPU, or spend money.

## Verified test envelope

The successful Kaggle quality run used:
- `zai-org/CogVideoX-2b`
- FP16 with Diffusers CPU offload, VAE slicing and tiling
- 30 inference steps, 49 frames, 8 fps
- 720 × 480 landscape output, no audio
- A recognisable but stylised boat/lake scene; not photorealistic

The worker deliberately accepts only a 3:2 output request. Portrait (9:16), widescreen (16:9), square, image-to-video, audio and multi-scene character consistency are not validated. The API must not route its current aspect-ratio options to this worker until those capabilities are implemented and tested.

## Model weights and build

The Docker image installs the pinned inference libraries but **does not download model weights**. Mount a locally approved copy of the exact CogVideoX-2B checkpoint at `/models/CogVideoX-2b`. The worker uses `local_files_only=True` so a missing mount fails closed instead of silently downloading multi-GB files.

Build from this directory and push the image to a registry you control only after reviewing the model/code/dependency licences. The image includes hardware-free validation tests. No GPU is required to build or run those tests.

## Required encrypted worker settings

- `FRAMEPILOT_COGVIDEOX_MODEL_PATH` (default `/models/CogVideoX-2b`)
- `FRAMEPILOT_S3_ENDPOINT` (HTTPS only)
- `FRAMEPILOT_S3_BUCKET`
- `FRAMEPILOT_S3_ACCESS_KEY`
- `FRAMEPILOT_S3_SECRET_KEY`
- Optional `FRAMEPILOT_S3_REGION`, `FRAMEPILOT_DOWNLOAD_TTL_SECONDS`, `FRAMEPILOT_COGVIDEOX_STEPS`

Do not put secrets in the browser or repository. Use private object storage and a deletion lifecycle. Limit serverless concurrency, configure a hard execution timeout, and scale to zero.

## Request contract

```json
{
  "input": {
    "prompt": "A small wooden boat crossing a calm lake at sunrise",
    "seconds": 5,
    "aspectRatio": "3:2"
  }
}
```

The worker generates the tested 49-frame sequence and trims it to 1–5 seconds. It validates the MP4 using ffprobe, uploads to the private S3-compatible bucket and returns the measured duration plus a short-lived signed URL. No audio is generated.

## Commercial licence review — unresolved blocker

Do not use this checkpoint in a paid or public commercial service yet. The Hugging Face model-card metadata has described the checkpoint as Apache-2.0, but the repository's published LICENSE file contains a separate CogVideoX licence with additional commercial-use registration and service-scale conditions. These signals conflict. The exact checkpoint revision, licence text and any required registration must be reviewed and resolved in writing before commercial deployment. Do not treat the model-card badge alone as commercial clearance. Keep this worker experimental and unavailable in the production model registry until that review is complete.

## Not production-ready

The CogVideoX output is not yet connected to FramePilot's API. The current API accepts 9:16, 16:9 and 1:1, whereas this experimental worker intentionally only supports the tested 3:2 format. The model has not passed portrait tests, load/concurrency tests, character consistency tests, security review, measured cost benchmarking or a full API-to-browser test. Keep `AI_PROVIDER_MODE=disabled` and billing disabled. Do not deploy paid compute without explicit approval.
