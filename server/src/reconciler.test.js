'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReconciler } = require('./reconciler');

function fakePool(initial) {
  const state = { ...initial };
  const queries = [];
  const client = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes('select * from generation_jobs')) return { rowCount: 1, rows: [state] };
      if (sql.includes('update generation_jobs set status=$1')) { state.status = params[0]; return { rowCount: 1, rows: [] }; }
      if (sql.includes("set status='failed'")) { state.status = 'failed'; state.reserved_credits = 0; return { rowCount: 1, rows: [] }; }
      if (sql.includes("set status='succeeded'")) { state.status = 'succeeded'; state.reserved_credits = 0; return { rowCount: 1, rows: [] }; }
      if (sql.includes("set status='reconciling'")) { state.status = 'reconciling'; return { rowCount: 1, rows: [] }; }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  return {
    state, queries,
    async connect() { return client; },
    async query(sql, params) {
      if (sql.includes('select id,provider_job_id')) return { rowCount: 1, rows: [{ id: state.id, provider_job_id: state.provider_job_id }] };
      return client.query(sql, params);
    },
  };
}

const job = { id: 'job-1', user_id: 'user-1', provider_job_id: 'rp-1', status: 'running',
  reserved_credits: 5, requested_seconds: 5 };

test('reconciler persists running state and does not settle credits', async () => {
  const pool = fakePool({ ...job });
  const reconciler = createReconciler({ pool, provider: { getStatus: async () => ({ status: 'running' }) } });
  const result = await reconciler.runOnce();
  assert.equal(result.checked, 1);
  assert.equal(pool.state.status, 'running');
  assert.equal(pool.queries.some(q => q.sql.includes('framepilot_apply_credit_entry')), false);
});

test('reconciler refunds reserved credits once a provider job fails', async () => {
  const pool = fakePool({ ...job });
  const reconciler = createReconciler({ pool, provider: { getStatus: async () => ({ status: 'failed', error: 'failed' }) } });
  await reconciler.runOnce();
  assert.equal(pool.state.status, 'failed');
  assert.equal(pool.queries.filter(q => q.sql.includes('framepilot_apply_credit_entry')).length, 1);
});

test('reconciler leaves invalid output reserved for manual review', async () => {
  const pool = fakePool({ ...job });
  const reconciler = createReconciler({ pool, provider: { getStatus: async () => ({ status: 'succeeded', output: { durationSeconds: 9, storage: { key: 'x' }, downloadUrl: 'https://x', downloadUrlExpiresInSeconds: 3600 } }) } });
  await reconciler.runOnce();
  assert.equal(pool.state.status, 'reconciling');
  assert.equal(pool.queries.some(q => q.sql.includes('framepilot_apply_credit_entry')), false);
});
