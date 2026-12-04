'use strict';

const BASE_URL = 'https://api.runpod.ai/v2';

function createRunpodClient(config = {}) {
  const apiKey = config.apiKey || process.env.RUNPOD_API_KEY || '';
  const endpointId = config.endpointId || process.env.RUNPOD_ENDPOINT_ID || '';
  const fetchImpl = config.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new TypeError('Node.js fetch is required.');

  function assertConfigured() {
    if (!apiKey || !endpointId) throw new Error('runpod_not_configured');
  }

  async function request(path, options = {}) {
    assertConfigured();
    const response = await fetchImpl(BASE_URL + '/' + encodeURIComponent(endpointId) + path, {
      ...options,
      headers: {
        Authorization: 'Bearer ' + apiKey,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      signal: options.signal,
    });
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error('runpod_invalid_response'); }
    if (!response.ok) {
      const error = new Error('runpod_request_failed');
      error.statusCode = response.status;
      error.providerMessage = String(data.error || data.message || '').slice(0, 500);
      throw error;
    }
    return data;
  }

  return Object.freeze({
    async submit(input, options = {}) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('generation_input_must_be_object');
      const data = await request('/run', {
        method: 'POST',
        body: JSON.stringify({ input }),
        signal: options.signal,
      });
      if (!data.id || typeof data.id !== 'string') throw new Error('runpod_missing_job_id');
      return { providerJobId: data.id, providerStatus: String(data.status || 'IN_QUEUE') };
    },

    async getStatus(providerJobId, options = {}) {
      if (typeof providerJobId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(providerJobId)) {
        throw new TypeError('invalid_provider_job_id');
      }
      const data = await request('/status/' + encodeURIComponent(providerJobId), {
        method: 'GET',
        signal: options.signal,
      });
      const status = String(data.status || '').toUpperCase();
      if (status === 'COMPLETED') {
        const output = data.output;
        const downloadUrl = typeof output?.downloadUrl === 'string' ? new URL(output.downloadUrl) : null;
        const duration = Number(output?.durationSeconds);
        const bucket = output?.storage?.bucket;
        const key = output?.storage?.key;
        if (
          !output || output.status !== 'succeeded' ||
          !downloadUrl || downloadUrl.protocol !== 'https:' ||
          typeof bucket !== 'string' || !bucket.trim() ||
          typeof key !== 'string' || !key.startsWith('framepilot/outputs/') ||
          !Number.isFinite(duration) || duration <= 0 || duration > 5.15
        ) {
          throw new Error('runpod_completed_without_valid_output');
        }
        return { status: 'succeeded', output };
      }
      if (status === 'FAILED' || status === 'CANCELLED' || status === 'TIMED_OUT') {
        return { status: 'failed', error: String(data.error || status).slice(0, 500) };
      }
      if (status === 'IN_QUEUE' || status === 'IN_PROGRESS') {
        return { status: status === 'IN_QUEUE' ? 'queued' : 'running' };
      }
      throw new Error('runpod_unknown_job_status');
    },
  });
}

module.exports = { createRunpodClient };
