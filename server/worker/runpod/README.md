# FramePilot Hosted GPU Worker (Runpod Serverless)

This is the first hosted-worker adapter for FramePilot. It is a deployable code package, **not a live service**. No endpoint, GPU, network volume, storage bucket, or paid account is created by this repository change.

## What it does

- Accepts a FramePilot scene prompt and a 1–5 second target duration.
- Runs the official Wan 2.2 TI2V-5B inference entrypoint already present in the container.
- Validates the generated MP4 with ffprobe.
- Uploads the result to a private S3-compatible bucket.
- Returns a time-limited download URL and measured output duration.
- Uses Runpod's serverless handler contract; the customer website should call FramePilot's own API, never Runpod directly.

## Required configuration before deployment

- `FRAMEPILOT_WAN_REPO`: path to the official Wan 2.2 checkout in the image.
- `FRAMEPILOT_MODEL_PATH`: path to model weights mounted into the worker.
- `FRAMEPILOT_S3_ENDPOINT`: private S3-compatible storage endpoint.
- `FRAMEPILOT_S3_BUCKET`: bucket name.
- `FRAMEPILOT_S3_ACCESS_KEY` and `FRAMEPILOT_S3_SECRET_KEY`: server-side credentials.
- `FRAMEPILOT_S3_REGION`: region, default `us-east-1`.
- `FRAMEPILOT_DOWNLOAD_TTL_SECONDS`: signed URL lifetime, default 3600.
- Runpod's own serverless worker configuration and GPU selection.

Do not place any of these secrets in the browser or Git repository. Configure them only in the worker provider's encrypted secret/environment settings. Use a private bucket and lifecycle deletion policy.

## Build and run

Build the image from this directory and push it to a container registry you control. Then configure a Runpod Serverless endpoint with this image and a GPU that passes the Wan 2.2 memory requirements. The Dockerfile intentionally does not download large model weights or start a GPU; model weights should be placed on an approved persistent network volume. This avoids accidental multi-gigabyte downloads and surprise storage charges during image builds.

## Request

```json
{
  "input": {
    "prompt": "A cinematic wide shot of a rainy neon street at night",
    "seconds": 5,
    "aspectRatio": "9:16",
    "requestId": "optional-idempotency-reference"
  }
}
```

The initial model path creates a native 121-frame five-second output and trims shorter requested clips. It does not generate audio. Final assembly, voice, captions, multi-scene continuity, user ownership checks, credit reservation/settlement and download authorization belong in the FramePilot control plane and must be completed before public launch.

## Safety and cost controls

- The handler caps prompt length and output duration and rejects arbitrary file paths.
- One inference per serverless worker instance.
- A job must have a bounded serverless execution timeout.
- Configure provider-level maximum workers, queue limits, spend alerts and automatic scale-to-zero.
- The API must authenticate the user, reserve credits atomically, and enforce per-user concurrency before dispatch.
- Store the S3 object privately; the presigned URL is short-lived.
- The handler reports actual duration; the API settles credits only after output validation and upload success.
- Failed jobs must release the entire reservation.
- Do not enable paid generation until the full model/code/dependency licence review is complete.

## Current limitations

This is a single-scene video worker. It is not a complete video product on its own. It does not provide user accounts, project persistence, scene orchestration, audio, moderation, billing, credit ledger, or a customer-facing generation API. No generation is proven until deployed on a real compatible GPU and benchmarked.
