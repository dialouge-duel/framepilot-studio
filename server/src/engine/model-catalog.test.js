'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getModel, listModels, isModelAvailable, validateGenerationRequest, validateGenerationOutput } = require('./model-catalog');

test('CogVideoX is accurately marked experimental and not connected', () => {
  const model = getModel('cogvideox-2b');
  assert.equal(model.status, 'experimental');
  assert.equal(model.availability, 'not-connected');
  assert.equal(model.capabilities.testedFrames, 49);
  assert.equal(model.capabilities.testedFps, 8);
  assert.equal(model.capabilities.audio, false);
  assert.equal(model.capabilities.portraitValidated, false);
  assert.equal(isModelAvailable(model.id), false);
});

test('Wan worker is packaged but not represented as a live engine', () => {
  const model = getModel('wan2.2-ti2v-5b');
  assert.equal(model.status, 'packaged-unverified');
  assert.equal(model.availability, 'not-connected');
  assert.equal(isModelAvailable(model.id), false);
});

test('unknown models are not selectable and registry is complete', () => {
  assert.equal(getModel('made-up-model'), null);
  assert.equal(isModelAvailable('made-up-model'), false);
  assert.deepEqual(listModels().map(model => model.id).sort(), ['cogvideox-2b', 'wan2.2-ti2v-5b']);
});


test('CogVideoX advertises only its actually tested landscape ratio', () => {
  assert.deepEqual(getModel('cogvideox-2b').capabilities.aspectRatios, ['3:2']);
  assert.equal(validateGenerationRequest('cogvideox-2b', { seconds: 5, aspectRatio: '3:2' }).reason, 'model_unavailable');
});

test('generation request validator fails closed for unknown and unavailable models', () => {
  assert.equal(validateGenerationRequest('missing', { seconds: 2, aspectRatio: '9:16' }).reason, 'unknown_model');
  assert.equal(validateGenerationRequest('wan2.2-ti2v-5b', { seconds: 2, aspectRatio: '9:16' }).reason, 'model_unavailable');
});

test('generation output validator requires private object identity and bounded HTTPS delivery', () => {
  const good = { downloadUrl: 'https://storage.example/signed', durationSeconds: 4.2,
    downloadUrlExpiresInSeconds: 3600, storage: { bucket: 'private', key: 'framepilot/outputs/a.mp4' } };
  assert.equal(validateGenerationOutput(good, 5), true);
  assert.equal(validateGenerationOutput({ ...good, downloadUrl: 'http://storage.example/a' }, 5), false);
  assert.equal(validateGenerationOutput({ ...good, storage: { ...good.storage, key: 'public/a.mp4' } }, 5), false);
  assert.equal(validateGenerationOutput({ ...good, durationSeconds: 9 }, 5), false);
  assert.equal(validateGenerationOutput({ ...good, downloadUrlExpiresInSeconds: 999999 }, 5), false);
});
