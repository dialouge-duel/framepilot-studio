# FramePilot Studio — Launch Pricing & Growth Plan

**Status:** Proposed commercial plan; not activated. No GPU, hosting, advertising, or payment spend is authorised by this document.

## Product promise

FramePilot is a video creation studio: idea → directed scenes → generated video → edited final MP4 → download. Script/storyboard tools support that promise; they are not the paid product by themselves.

Do not advertise hosted AI video generation as available until the hosted generation path has passed the end-to-end launch gates in `GPU_INFRASTRUCTURE_AND_UNIT_ECONOMICS.md`.

## Initial model and infrastructure

- First model candidate: Wan 2.2 TI2V-5B, subject to commercial licence review of the complete model and code stack.
- First compute candidate: Runpod Serverless RTX 4090, because it bills by usage and can scale workers with demand.
- Keep the provider behind a replaceable adapter. Do not hard-wire provider details into the customer-facing app.
- Start with one worker at a time per GPU; use a durable queue, per-user concurrency controls, retry caps and spend limits.
- The model generates silent clips. Audio, captions, transitions, and final MP4 assembly are separate product pipeline steps.

## Cost model — planning only

Runpod's published Serverless RTX 4090 rate was $1.34/GPU-hour on 3 December 2026. An independent RTX 4090 test reported about 8.6 minutes for a five-second clip in one benchmark; other tests report faster warm runs. These are not FramePilot measurements.

At 8.6 minutes:
- Raw GPU cost per five-second clip: about $0.192.
- At an indicative ₹92.86/USD: about ₹17.80 per five-second clip.
- With a 35% allowance for overhead and 1.2 attempts per successful result: approximately ₹28.80 per five-second output, or ₹5.76 per final video second.

This excludes GST, payment fees, storage, bandwidth, voice/music, support, moderation, idle capacity, refunds and abnormal retries. It is a cautious planning assumption, not a quote or a verified unit cost. Benchmark actual output quality, speed, cold starts, failure rate and total cost before enabling paid plans.

## Proposed customer pricing (India launch hypothesis)

Price by final exported video duration, not by prompt count. One credit represents one final generated second. A failed generation must refund its reserved credits. Regeneration is a new charge only after the user chooses to regenerate.

| Offer | Proposed price | Included video time | Effective price |
|---|---:|---:|---:|
| First-look sample | Free, one per verified account | One short, watermarked 5-second sample | Trial only |
| Starter pack | ₹399 | 25 seconds | ₹15.96/second |
| Creator pack | ₹899 | 75 seconds | ₹11.99/second |
| Studio pack | ₹1,999 | 180 seconds | ₹11.11/second |
| Creator monthly | ₹799/month | 50 seconds/month | ₹15.98/second |

These are hypotheses for customer testing, not live offers. Do not publish until measured cost leaves a sustainable contribution margin after taxes, payment fees, retries and storage. If measured cost is higher, raise prices or reduce included seconds; never silently subsidise unlimited use.

### Customer value and retention

- Show an accurate cost estimate before generation.
- Let users preview and approve each scene before spending credits.
- Preserve approved scenes when another scene is regenerated.
- Include a clear generation status, expected wait estimate only when measured, and downloadable MP4.
- Keep projects and exports available for a clearly disclosed retention period.
- Make cancellation, refunds for failed jobs, credit balances and expiry rules clear.
- Avoid unlimited plans until real usage distributions and GPU costs are known.

## Growth and advertising

No one can guarantee that FramePilot will appear on every Google, Instagram or advertising page. Reach requires discovery, content, approval by each platform, and usually an advertising budget.

### Organic launch foundations
1. Public landing page with a clear product demo, example outputs, pricing, FAQ, contact and privacy/terms pages.
2. Search-friendly page titles, descriptions, canonical URL, Open Graph/social preview, sitemap, robots file and structured product information.
3. Google Search Console and analytics after the domain and privacy disclosures are ready.
4. Publish demo videos showing the complete idea-to-download journey, not just interface screenshots.
5. Create focused pages for use cases: Instagram Reels, YouTube Shorts, product ads, explainers and regional-language storytelling.
6. Invite a small creator cohort; collect permissioned testimonials and real output examples.

### Paid distribution (only after approval)
- Google Search campaigns for high-intent video creation queries.
- Instagram/Facebook Reels ads using real FramePilot-generated examples.
- Retarget visitors only with consent and appropriate disclosures.
- Start with a small capped experiment and measure cost per activated creator and paid conversion. Do not spend until the user approves the exact budget.

## Required launch gates

1. Commercial rights review for model weights, code, dependencies, input assets and generated outputs.
2. Hosted GPU worker deployed and benchmarked; no local-machine requirement for customers.
3. End-to-end text-to-video and image-to-video, with progress, retries and downloadable MP4 verified.
4. Multi-scene assembly, audio track, captions, aspect ratios and export tested on desktop and mobile.
5. Accounts, email verification, password recovery, abuse prevention and rate limits.
6. Durable jobs, storage, signed download links, retention/deletion controls and recovery after worker failure.
7. Atomic credit reservation/settlement/refunds, idempotent payment webhooks, invoices and tax review.
8. Moderation, copyright/consent policy, privacy policy, terms, support and incident process.
9. 100-job controlled benchmark and a closed creator beta before public paid launch.
10. Hard monthly and daily spend limits; automatic GPU shutdown/scale-to-zero; alerts before thresholds.

## What is not authorised

- No paid GPU trial or deployment.
- No paid hosting, database, storage, domain, API, advertising or subscription.
- No live billing or customer credit sales.
- No claim of unlimited generation or guaranteed instant output.

Any paid test requires a separate approval showing provider, GPU, region, maximum runtime, total cap in USD and INR, storage/network charges, job count and automatic shutdown behaviour.
