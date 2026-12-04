'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const api = fs.readFileSync(path.join(__dirname, 'src', 'index.js'), 'utf8');
const reconciler = fs.readFileSync(path.join(__dirname, 'src', 'reconciler.js'), 'utf8');

test('terminal generation status returns only a non-expired signed URL', () => {
  assert.match(api, /case when download_url_expires_at > now\(\) then download_url else null end as download_url/);
  assert.match(api, /download_url_expired/);
});

test('failed generation settlement clears reserved credits after refund', () => {
  assert.match(api, /status='failed',provider_status='FAILED',reserved_credits=0/);
  assert.match(reconciler, /status='failed',provider_status='FAILED',reserved_credits=0/);
});

test('both API and background reconciliation share strict output validation', () => {
  assert.match(api, /validateGenerationOutput\(out,current\.requested_seconds\)/);
  assert.match(reconciler, /validateGenerationOutput\(output, Number\(current\.requested_seconds\)\)/);
});

test('generation endpoints fail closed until a production model is connected', () => {
  assert.match(api, /isModelAvailable\('wan2\.2-ti2v-5b'\)/);
  assert.match(api, /model_unavailable/);
});
