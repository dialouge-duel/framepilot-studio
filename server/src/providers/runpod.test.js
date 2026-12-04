'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRunpodClient } = require('./runpod');

function fakeFetch(payload, status = 200) {
  return async (url, options) => ({
    ok: status >= 200 && status < 300,
    status,
    url,
    options,
    text: async () => JSON.stringify(payload),
  });
}

test('provider requires credentials and endpoint before sending requests', async () => {
  const client = createRunpodClient({ apiKey: '', endpointId: '', fetchImpl: fakeFetch({}) });
  await assert.rejects(() => client.submit({ prompt: 'test' }), /runpod_not_configured/);
});

test('submit sends input to the private endpoint and returns provider job id', async () => {
  const client = createRunpodClient({
    apiKey: 'test-key', endpointId: 'endpoint-1',
    fetchImpl: fakeFetch({ id: 'job_123', status: 'IN_QUEUE' }),
  });
  const result = await client.submit({ prompt: 'A cinematic shot', seconds: 5 });
  assert.deepEqual(result, { providerJobId: 'job_123', providerStatus: 'IN_QUEUE' });
});

test('status maps queue and running states', async () => {
  for (const [provider, expected] of [['IN_QUEUE', 'queued'], ['IN_PROGRESS', 'running']]) {
    const client = createRunpodClient({
      apiKey: 'test-key', endpointId: 'endpoint-1',
      fetchImpl: fakeFetch({ status: provider }),
    });
    assert.deepEqual(await client.getStatus('job_123'), { status: expected });
  }
});

test('status returns validated successful output only', async () => {
  const output = { status: 'succeeded', downloadUrl: 'https://storage.example/signed', storage: { bucket: 'private', key: 'framepilot/a.mp4' } };
  const client = createRunpodClient({
    apiKey: 'test-key', endpointId: 'endpoint-1',
    fetchImpl: fakeFetch({ status: 'COMPLETED', output }),
  });
  assert.deepEqual(await client.getStatus('job_123'), { status: 'succeeded', output });
  const invalid = createRunpodClient({
    apiKey: 'test-key', endpointId: 'endpoint-1',
    fetchImpl: fakeFetch({ status: 'COMPLETED', output: {} }),
  });
  await assert.rejects(() => invalid.getStatus('job_123'), /without_valid_output/);
});

test('status rejects insecure or out-of-scope output locations and invalid durations', async () => {\n  const base = { status: 'succeeded', durationSeconds: 4.8, downloadUrl: 'https://storage.example/signed', storage: { bucket: 'private', key: 'framepilot/outputs/a.mp4' } };\n  for (const output of [\n    { ...base, downloadUrl: 'http://storage.example/file' },\n    { ...base, storage: { ...base.storage, key: '../private.mp4' } },\n    { ...base, durationSeconds: 0 },\n    { ...base, durationSeconds: 99 },\n    { ...base, storage: { key: 'framepilot/outputs/a.mp4' } },\n  ]) {\n    const client = createRunpodClient({ apiKey: 'test-key', endpointId: 'endpoint-1', fetchImpl: fakeFetch({ status: 'COMPLETED', output }) });\n    await assert.rejects(() => client.getStatus('job_123'), /without_valid_output/);\n  }\n});\n\ntest('status maps terminal failure and rejects invalid job identifiers', async () => {
  const client = createRunpodClient({
    apiKey: 'test-key', endpointId: 'endpoint-1',
    fetchImpl: fakeFetch({ status: 'FAILED', error: 'worker failed' }),
  });
  assert.deepEqual(await client.getStatus('job_123'), { status: 'failed', error: 'worker failed' });
  await assert.rejects(() => client.getStatus('../secret'), /invalid_provider_job_id/);
});

test('provider errors do not expose response bodies without bounds', async () => {
  const client = createRunpodClient({
    apiKey: 'test-key', endpointId: 'endpoint-1',
    fetchImpl: fakeFetch({ error: 'provider error' }, 503),
  });
  await assert.rejects(() => client.submit({ prompt: 'test' }), error => error.statusCode === 503 && error.providerMessage === 'provider error');
});
