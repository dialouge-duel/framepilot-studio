# FramePilot GPU Infrastructure & Unit Economics Plan

**Status:** Proposal only — no GPU has been rented, no provider account has been activated, and no spending is authorised.
**Prepared:** 3 December 2026
**Currency:** INR estimates use USD/INR ₹92.8649 (RBI reference rate shown 3 Dec 2026). Actual card conversion, taxes and provider billing may differ.

## 1. Executive recommendation

Build FramePilot as a GPU-independent AI video platform:

- FramePilot owns the product, creative workflow, project model, API, job orchestration, queue, credit ledger, asset library, safety rules and customer experience.
- GPU providers supply replaceable compute workers; no provider-specific API should leak into the product contract.
- Start with one measured Wan 2.2 TI2V-5B workload on a rented 24 GB+ GPU, using a short, explicitly approved test window.
- Keep production generation disabled until the end-to-end benchmark, safety, licensing, billing and refund gates pass.
- Use on-demand/scale-to-zero capacity first. Do not reserve or commit to monthly GPU capacity until utilisation is demonstrated.
- Never launch unlimited generation. Every plan must have a clear included-credit allowance and concurrency/rate limits.

The first deployment target is a single-GPU worker pool, not a multi-GPU cluster. A second provider/worker class is added only after measured quality, reliability and unit cost justify it.

## 2. What exists today versus what is missing

The repository has a generation-plan/credit-settlement core and a local worker integration scaffold. It does **not** currently have a deployed GPU worker, production queue, persistent job orchestration, cloud asset store, account system, live wallet, or verified end-to-end generation. The local worker requires a compatible Linux/CUDA setup, model files and dependencies. Generation remains disabled.

This plan is a deployment and validation blueprint, not evidence that generation is live.

## 3. Model and workload baseline

### Initial benchmark candidate

Wan 2.2 TI2V-5B is the initial text-to-video and image-to-video candidate because its official model card documents 720p output and a single-GPU path on a 24 GB GPU such as an RTX 4090. The official recipe uses memory-offload and CPU T5 options on smaller GPUs. This is a candidate, not a production endorsement; exact model/code licensing, checkpoint provenance, commercial terms and safety controls must be reviewed before launch.

The model produces silent video; voice, music and sound design are separate workloads and separate cost centres.

### Benchmark assumptions used for planning

- Output unit: 5-second, 720p source clip.
- Warm RTX 4090 inference planning benchmark: approximately 4 minutes per clip (published independent test; the official model card provides benchmark tables but not a directly extracted text value in this plan).
- Cold/first-run planning case: approximately 9.6 minutes including model load, based on a published test reporting 574 seconds for a first clip.
- Provider reference: Runpod RTX 4090 Pod at $0.89/GPU-hour; Serverless RTX 4090 listed at $1.34/hour.
- FX: ₹92.8649/USD.

These are planning inputs, not FramePilot measurements. They vary by resolution, steps, model version, quantisation, GPU, disk, caching, driver, prompt and runtime. The first paid test must benchmark the exact production container and settings.

## 4. GPU cost model

### Direct compute calculation

For a warm 5-second clip on a $0.89/hour RTX 4090 Pod:

- GPU time = 4/60 = 0.0667 GPU-hours.
- Direct GPU cost = $0.89 × 0.0667 = $0.0593 per 5-second clip.
- INR estimate = $0.0593 × ₹92.8649 = **₹5.51 per 5-second clip**, or **₹1.10 per generated second**.

Cold-start planning case:

- GPU time = 574/3600 = 0.1594 GPU-hours.
- Direct GPU cost = $0.89 × 0.1594 = $0.1419 per clip.
- INR estimate = **₹13.18 per 5-second clip**, or **₹2.64 per generated second**.

These figures are GPU compute only. They exclude storage, bandwidth, CPU/RAM, queue/API services, monitoring, retries, moderation, payment fees, taxes, support and idle capacity.

### Planning allowance, not a quote

For a preliminary budget, apply:
- 35% allowance for non-GPU infrastructure and operational overhead; and
- 20% retry/rework allowance.

This gives an indicative warm-case planning cost of about **₹8.93 per 5-second clip / ₹1.79 per generated second**. The cold-start case is about **₹21.35 per 5-second clip / ₹4.27 per generated second**.

The 35% and 20% factors are conservative planning assumptions, not observed FramePilot cost data. Replace them with actual measurements after the pilot.

### Example workloads

| Generated output | Warm direct GPU estimate | Warm planning estimate (incl. allowances) | Cold planning estimate |
|---|---:|---:|---:|
| 5 seconds | ₹5.51 | ₹8.93 | ₹21.35 |
| 15 seconds | ₹16.53 | ₹26.79 | ₹64.05 |
| 30 seconds | ₹33.06 | ₹53.58 | ₹128.10 |
| 60 seconds | ₹66.12 | ₹107.16 | ₹256.20 |

These estimates assume linear scaling and a warm worker for the warm case. They are not customer prices. Multiple separate scene jobs, model reloads, failed jobs or longer clips can change the result materially.

### Throughput

At four minutes per five-second clip, one RTX 4090 worker produces roughly 75 generated-video seconds per GPU-hour while continuously busy. At 65% effective utilisation, plan around 49 generated-video seconds per wall-clock hour. This is a simple capacity estimate, not a service-level guarantee.

Approximate GPU-hours per 1,000 generated video seconds:
- Warm, continuously busy: 13.3 GPU-hours.
- At 65% effective utilisation: 20.5 wall-clock GPU-hours per 1,000 output seconds.

## 5. Provider strategy

### Pilot preference: Runpod Pods

Use a Runpod Pod for the first controlled benchmark because the published price is visible and a persistent worker can keep the model loaded between scene jobs. Current public reference rates surfaced for this plan include:
- RTX 4090 Pod: $0.89/hour.
- RTX 4090 Serverless: $1.34/hour.
- L40S Pod: $1.09/hour.
- H100 PCIe Pod: $2.89/hour.

A Pod is preferable for the initial warm-model benchmark; Serverless may be preferable later if scale-to-zero and cold-start behaviour meet the product's latency target. Validate the exact storage, network, region, availability, billing granularity and tax terms before use.

### Secondary / price-discovery option: Vast.ai

Vast.ai is a marketplace, not a fixed-rate production guarantee. Its live listing prices can be substantially lower but vary with host, availability, region and reliability. Do not base customer pricing on the cheapest advertised offer. Use only for non-sensitive experiments after security, data handling, uptime and host trust are evaluated.

### Enterprise / India-region option: AWS

AWS is a possible later option where enterprise controls, network integration and regional procurement matter. A current third-party price index lists AWS Mumbai GPU-hour equivalents materially above the low-cost specialist GPU marketplace examples. AWS instance sizing and regional availability must be verified directly before procurement. Do not start on AWS H100 for this first 5B benchmark unless a specific requirement justifies the premium.

### Provider decision

1. Benchmark RTX 4090-class capacity first.
2. Benchmark L40S / 48 GB as an alternative if memory headroom, availability or reliability is better.
3. Benchmark H100 only if throughput/latency or concurrent model loading creates a measurable business case.
4. Keep at least one alternate provider integration in the design; do not make it active until tested.

## 6. Target production architecture

### Control plane (always-on, small footprint)

- Web/PWA frontend.
- API gateway and authentication.
- PostgreSQL for users, projects, scene graph, job state and credit ledger.
- Redis or equivalent durable queue/broker.
- Object storage for source/reference/generated assets, with lifecycle and retention policies.
- Signed upload/download URLs; private-by-default asset access.
- Observability: structured logs, metrics, traces, queue age, GPU utilisation, model load time, generation time, failure reason and spend.
- Moderation and abuse controls before queue admission and before publishing.

The control plane should be inexpensive and independent of GPU scaling. It must never contain provider secrets in frontend code.

### GPU data plane

- Containerised FramePilot worker with pinned model/runtime versions.
- Worker pulls a job from the queue, validates its lease and model capability, downloads authorised references, generates the clip, probes output, uploads the asset, and reports measured duration and GPU seconds.
- Worker heartbeat and lease renewal; jobs recover safely after worker loss.
- One active generation per GPU initially; introduce concurrency only after memory and throughput tests.
- Warm worker pool for normal usage; scale to zero when the queue is empty and no paid latency commitment exists.
- Separate worker pools for video, image and audio models so each workload can scale independently.
- Provider adapter interface so Runpod, Vast, AWS or owned hardware can be swapped without changing the customer API.

### Job lifecycle

queued → reserved → running → uploading → succeeded / failed / cancelled.

- Reserve credits atomically before queue admission.
- Idempotency key for every user submission.
- Heartbeat and hard timeout.
- On success, settle against measured final generated duration and return unused reservation.
- On failure/cancel, refund according to policy.
- Never charge for a failed output.
- Retries require a new attempt record and are costed internally; do not silently double-charge the user.
- Keep approved scenes and prior versions immutable; a revision creates a new version.

## 7. Credit and pricing policy

The proposed policy remains **1 credit = 1 second of final generated video**. It is a billing unit, not a compute-cost equivalence.

The existing proposed Creator price is ₹399/month, but the included monthly credit allowance is not yet final. Do not publish the ₹399 plan as an unlimited plan.

Recommended commercial structure after measured cost validation:
- Free preview: small, one-time allowance with verified email, rate limits and abuse prevention.
- Creator: ₹399/month with a strictly capped included-credit allowance.
- Higher tiers: higher caps, queue priority and larger project storage, not unlimited GPU.
- Top-ups: one-time credit packs, with expiry/refund policy disclosed clearly.
- Separate limits for video, image and audio if their compute economics differ.
- Charge credits only for successful generated output; failed jobs refund.

### Illustrative ₹399 plan guardrail

Do not decide plan allowance from the sticker price alone. Calculate:

Net revenue = customer payment excluding applicable GST and payment fees.
Contribution = net revenue − GPU compute − storage/bandwidth − queue/control-plane allocation − moderation/support allocation − refunds/retries.

Using the preliminary warm planning estimate of ₹1.79 per video second:
- 50 included video seconds imply ~₹89.50 estimated variable cost.
- 100 seconds imply ~₹179.
- 150 seconds imply ~₹268.50.

These are not final plan recommendations. The 50-credit welcome allocation previously discussed is especially sensitive to account farming and repeated generations; it must be email-verified, rate-limited and measured before public release.

Before launch, choose a target contribution margin (initial planning target: at least 50% after variable costs, before fixed salaries/marketing) and solve the maximum included credits from actual net revenue and measured cost. GST, gateway fees and taxes must be handled by a qualified accountant/payment setup.

## 8. Demand and capacity scenarios

Using the 65%-utilised warm RTX 4090 planning throughput (~49 generated seconds per wall-clock GPU-hour):

| Monthly generated output | Approx. GPU-hours required | Approx. 4090 worker equivalents running continuously |
|---|---:|---:|
| 10,000 video seconds | 205 | 0.28 |
| 50,000 video seconds | 1,026 | 1.43 |
| 100,000 video seconds | 2,052 | 2.85 |
| 500,000 video seconds | 10,260 | 14.25 |
| 1,000,000 video seconds | 20,520 | 28.5 |

These are average monthly equivalents, not peak concurrency. Actual capacity must include queue peaks, maintenance, worker failures and model warm-up. Autoscaling should use queue age and predicted service time, not just CPU utilisation.

## 9. Launch gates — must pass before public paid generation

### Gate A — exact model validation
- Verify model weights and code licenses and notices for commercial use.
- Pin model commit, checkpoint checksum, container digest and dependency versions.
- Validate prompt adherence, 9:16 framing, 720p quality, output duration and silent-audio expectations.
- Benchmark at least 100 jobs across prompt categories and repeat runs.
- Measure cold start, warm inference, GPU seconds, peak VRAM, output size and failure rate.
- Test reference-image continuity across a five-scene project.

### Gate B — reliability and safety
- Queue persistence, worker crash recovery, retries, cancellation and timeout tests.
- Upload/download permissions and signed URL expiry.
- Content moderation, prohibited content handling, copyright/user rights notice and report process.
- Load test with realistic concurrent users.
- Data retention, deletion, backups and privacy policy.
- Abuse controls: email verification, per-account and per-IP limits, generation concurrency and spend ceilings.

### Gate C — money correctness
- Atomic credit reservation/settlement/refund under concurrent requests.
- Idempotent payment webhooks and reconciliation.
- No client-side authority over balances or output duration.
- GST, payment gateway fees, refund policy and invoices validated.
- Provider spend cap and alerts; kill switch to stop new jobs automatically.

### Gate D — launch operations
- Customer-visible queue estimate and job status.
- Support contact, incident runbook and status messaging.
- Daily GPU cost and gross-margin dashboard.
- Rollback path for model/runtime regression.
- Terms, privacy, content policy, licensing disclosures and age/safety review.

## 10. Staged execution plan

### Stage 0 — free engineering only (current)
- Keep AI generation disabled.
- Finish API/job/asset contract, queue adapter interface, worker image and tests.
- Improve UI so generation is clearly labelled unavailable until a worker is actually ready.
- Build cost calculator, admin kill switch and observability hooks.
- No cloud GPU is started.

### Stage 1 — approval-gated benchmark
Requires explicit written approval for a specific maximum amount and time window.
- Rent one RTX 4090-class GPU for a short benchmark window.
- Run 100 controlled jobs with model already loaded and a cold-start sample.
- Record actual cost per successful generated second, retry rate, latency and quality.
- Stop automatically at the approved budget/time limit.
- Do not use real customer data.

### Stage 2 — closed alpha
Only after Gate A/B pass:
- Invite a small group.
- Cap each account and total daily GPU spend.
- No annual subscriptions or unlimited plans.
- Measure actual customer retry patterns and support burden.
- Keep a manual operator kill switch.

### Stage 3 — paid beta
Only after Gate C/D pass:
- Enable payments and server-side credit ledger.
- Publish capped plans based on actual unit economics.
- Autoscale with a hard monthly spend ceiling.
- Monitor contribution margin daily.

### Stage 4 — scale
- Add GPU capacity by region/provider based on queue and utilisation.
- Add a higher-quality model only if quality uplift and economics justify it.
- Consider reserved capacity only when utilisation is consistently high and forecasts support it.
- Add dedicated image/audio workers and a model evaluation pipeline.

## 11. Approval and spending policy

No spending is authorised by this document.

Before any paid GPU action, present:
1. Provider and exact GPU type/region.
2. Hourly price and billing granularity.
3. Storage, bandwidth and other charges.
4. Maximum runtime and total spend cap in USD and INR.
5. Exact benchmark jobs and expected outputs.
6. Auto-shutdown method and a manual kill switch.
7. Explicit user approval.

No GPU instance, storage volume, paid API, reserved commitment, subscription or payment integration may be activated without that approval.

## 12. Sources and assumptions

All price references are snapshots surfaced on 3 December 2026 and can change:
- Runpod pricing: https://www.runpod.io/pricing — published Pod and Serverless rates; selected RTX 4090, L40S and H100 references.
- Vast.ai live pricing guide: https://vast.ai/article/how-much-does-it-cost-to-rent-a-gpu-in-the-cloud-live-pricing-guide — marketplace prices are variable offers, not guaranteed production rates.
- Official Wan 2.2 TI2V-5B model card: https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B — model capabilities, 720p recipe and 24 GB GPU guidance.
- Wan 2.2 test timing reference: https://quantslant.com/wan-2-2-local-gpu-test/ — independent RTX 4090 timing notes, including warm and first-run examples.
- RBI reference exchange rates: https://www.rbi.org.in/ — ₹92.8649 per USD shown for 3 December 2026.
- AWS accelerated compute instance specifications: https://aws.amazon.com/ec2/instance-types/accelerated-computing/ — GPU instance specifications.

Third-party benchmark timings and pricing are planning inputs only. The production cost model must be replaced by FramePilot's own measured results before setting credit allowances or making profitability claims.
