'use strict';

// FramePilot-owned model registry. Availability describes verified product state,
// not whether a third-party checkpoint exists or can run in a notebook.
const MODELS = Object.freeze({
  'cogvideox-2b': Object.freeze({
    id: 'cogvideox-2b',
    name: 'CogVideoX-2B',
    runtime: 'diffusers',
    status: 'experimental',
    verification: 'kaggle-t4-manual-test',
    capabilities: Object.freeze({
      task: 'text-to-video',
      testedFrames: 49,
      testedFps: 8,
      testedResolution: '720x480',
      aspectRatios: Object.freeze(['3:2']),
      maxSeconds: 5,
      testedSteps: 30,
      audio: false,
      portraitValidated: false,
    }),
    availability: 'not-connected',
    note: 'Generated in a temporary Kaggle session; not deployed as a hosted API.',
  }),
  'wan2.2-ti2v-5b': Object.freeze({
    id: 'wan2.2-ti2v-5b',
    name: 'Wan 2.2 TI2V 5B',
    runtime: 'runpod-serverless',
    status: 'packaged-unverified',
    verification: 'hardware-free-worker-tests',
    capabilities: Object.freeze({
      task: 'text-to-video',
      maxSeconds: 5,
      aspectRatios: Object.freeze(['9:16', '16:9', '1:1']),
      audio: false,
    }),
    availability: 'not-connected',
    note: 'Worker package passes request/contract tests; no endpoint, model weights, or storage credentials are configured.',
  }),
});

function getModel(id) {
  return MODELS[id] || null;
}
function listModels() {
  return Object.values(MODELS);
}
function isModelAvailable(id) {
  const model = getModel(id);
  return Boolean(model && model.availability === 'connected' && model.status === 'production');
}

function validateGenerationRequest(modelId, request) {
  const model = getModel(modelId);
  if (!model) return { valid: false, reason: 'unknown_model' };
  if (!isModelAvailable(modelId)) return { valid: false, reason: 'model_unavailable' };
  const caps = model.capabilities;
  if (!Number.isInteger(request?.seconds) || request.seconds < 1 ||
      (caps.maxSeconds && request.seconds > caps.maxSeconds)) {
    return { valid: false, reason: 'unsupported_duration' };
  }
  if (!Array.isArray(caps.aspectRatios) || !caps.aspectRatios.includes(request.aspectRatio)) {
    return { valid: false, reason: 'unsupported_aspect_ratio' };
  }
  return { valid: true, model };
}

function validateGenerationOutput(output, requestedSeconds) {
  let url;
  try { url = new URL(output?.downloadUrl); } catch { return false; }
  const duration = Number(output?.durationSeconds);
  const expires = Number(output?.downloadUrlExpiresInSeconds);
  return url.protocol === 'https:' &&
    typeof output?.storage?.bucket === 'string' && output.storage.bucket.trim().length > 0 &&
    typeof output?.storage?.key === 'string' &&
    output.storage.key.startsWith('framepilot/outputs/') &&
    Number.isFinite(duration) && duration > 0 && duration <= requestedSeconds + 0.15 &&
    Number.isFinite(expires) && expires > 0 && expires <= 86400;
}

module.exports = { MODELS, getModel, listModels, isModelAvailable, validateGenerationRequest, validateGenerationOutput };
