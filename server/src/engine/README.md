# FramePilot Engine

FramePilot Engine is the product-owned generation and filmmaking runtime. The browser UI talks only to FramePilot APIs. The API coordinates a queue and a model worker; no third-party generation API is part of the product contract.

## Engine responsibilities

1. Turn the approved creative brief into a scene graph.
2. Maintain character, wardrobe, location, prop, camera and style continuity as reusable project references.
3. Generate stills, image-to-video clips, text-to-video clips and voice assets through a pluggable local model runtime.
4. Support per-scene revisions without invalidating approved scenes.
5. Store source and generated assets against a project.
6. Assemble scene outputs, audio, captions and transitions into the final master.
7. Reserve credits before work, settle against actual output duration on success, and refund on failure/cancellation.

## Credit policy target

**1 credit = 1 second of final generated video.** A 30-second final generated video targets 30 credits. This is a product pricing rule, not proof that compute costs one credit or that the business can profit at that price. Validate it against measured GPU time, retry rate, storage, bandwidth, support and payment fees before paid launch.

The core implements duration quoting and safe settlement math only. It does not issue or deduct live wallet credits. Production settlement must be atomic in PostgreSQL with idempotency keys.

## Runtime strategy

- The orchestration contract is owned by FramePilot.
- Initial model execution target: self-hosted open-weight models on a compatible GPU, with no per-request vendor API.
- Experimental model tested on a free Kaggle T4: CogVideoX-2B through Diffusers (`zai-org/CogVideoX-2b`). The quality run used FP16, CPU offload, VAE slicing/tiling, 30 inference steps, 49 frames at 8fps and produced a recognisable but stylised landscape clip. It is not a hosted runtime; portrait output, audio, throughput under concurrent users and production reliability are not validated.
- Separate hosted-worker package: Wan 2.2 TI2V-5B. Hardware-free validation passes, but no endpoint, weights or object-storage credentials exist. It must not be described as connected.
- Image-model selection must pass license review, quality tests, reference consistency tests and measured inference requirements before inclusion.
- A local worker can run without per-generation API tokens, but it still consumes electricity, GPU time, disk and bandwidth. A free public website cannot provide unlimited GPU inference without someone funding compute.

## Current status

The orchestration core, provider contract, model registry and unit-testable credit policy are implemented. CogVideoX-2B has been manually exercised in a temporary Kaggle T4 session, but no model runtime is attached to the API, no GPU worker is deployed, and no hosted queue/storage service is deployed. The Wan worker is packaged but unconfigured. AI generation remains disabled. Do not enable paid generation or advertise the engine as live until end-to-end GPU tests pass.

## Model acceptance tests

- Prompt adherence and camera motion
- Character identity across at least five scenes
- Text-to-video and image-to-video
- Scene duration, frame rate and resolution controls
- Failed-job retry and credit refund
- Per-scene regeneration without touching approved scenes
- Output quality at mobile viewing size
- Real GPU seconds and memory peak per generated second
- License and commercial use verification for exact checkpoint and code version
