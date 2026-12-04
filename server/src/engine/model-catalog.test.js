'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getModel, listModels, isModelAvailable } = require('./model-catalog');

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
