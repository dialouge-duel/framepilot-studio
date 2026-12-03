'use strict';

require('dotenv').config();
const { Pool } = require('pg');
const { createRunpodClient } = require('./providers/runpod');

function createReconciler({ pool, provider, logger = console, batchSize = 25 }) {
  if (!pool || !provider) throw new TypeError('pool_and_provider_required');

  async function settleOne(job) {
    let status;
    try {
      status = await provider.getStatus(job.provider_job_id);
    } catch (error) {
      logger.warn?.('generation_reconcile_provider_error', { jobId: job.id, message: error.message });
      return 'deferred';
    }

    const client = await pool.connect();
    try {
      await client.query('begin');
      const locked = await client.query(
        'select * from generation_jobs where id=$1 for update',
        [job.id],
      );
      if (!locked.rowCount) { await client.query('commit'); return 'missing'; }
      const current = locked.rows[0];
      if (['succeeded', 'failed', 'cancelled'].includes(current.status)) {
        await client.query('commit');
        return 'already_terminal';
      }

      if (status.status === 'queued' || status.status === 'running') {
        await client.query(
          'update generation_jobs set status=$1,provider_status=$2,updated_at=now() where id=$3',
          [status.status, status.status, job.id],
        );
      } else if (status.status === 'failed') {
        await client.query(
          'select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',
          [current.user_id, 'release', current.reserved_credits, -current.reserved_credits,
            'generation_job', job.id, 'job-release:' + job.id, 'Generation failed; reserved credits refunded'],
        );
        await client.query(
          "update generation_jobs set status='failed',provider_status='FAILED',reserved_credits=0,error_code='provider_generation_failed',completed_at=now(),updated_at=now() where id=$1",
          [job.id],
        );
      } else if (status.status === 'succeeded') {
        const output = status.output;
        const actual = Number(output.durationSeconds);
        const charged = Math.ceil(actual);
        if (!Number.isFinite(actual) || actual <= 0 ||
            actual > Number(current.requested_seconds) + 0.15 ||
            charged > current.reserved_credits ||
            !output.storage?.key || !output.downloadUrl ||
            !Number.isFinite(Number(output.downloadUrlExpiresInSeconds))) {
          await client.query(
            "update generation_jobs set status='reconciling',error_code='output_validation_requires_review',updated_at=now() where id=$1",
            [job.id],
          );
          await client.query('commit');
          return 'needs_review';
        }
        await client.query(
          'select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',
          [current.user_id, 'consume', 0, -charged, 'generation_job', job.id,
            'job-consume:' + job.id, 'Settle generated video credits'],
        );
        const refund = current.reserved_credits - charged;
        if (refund > 0) {
          await client.query(
            'select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',
            [current.user_id, 'release', refund, -refund, 'generation_job', job.id,
              'job-release-unused:' + job.id, 'Refund unused reserved credits'],
          );
        }
        await client.query(
          "update generation_jobs set status='succeeded',provider_status='COMPLETED',output_storage_key=$1,output_duration_seconds=$2,download_url=$3,download_url_expires_at=now()+($4::int * interval '1 second'),reserved_credits=0,completed_at=now(),updated_at=now() where id=$5",
          [output.storage.key, actual, output.downloadUrl,
            Number(output.downloadUrlExpiresInSeconds), job.id],
        );
      }
      await client.query('commit');
      return status.status;
    } catch (error) {
      await client.query('rollback');
      logger.error?.('generation_reconcile_settlement_error', { jobId: job.id, message: error.message });
      return 'error';
    } finally {
      client.release();
    }
  }

  async function runOnce() {
    const found = await pool.query(
      "select id,provider_job_id from generation_jobs where provider='runpod' and provider_job_id is not null and status in ('queued','running','reconciling') order by updated_at asc nulls first limit $1",
      [batchSize],
    );
    const results = [];
    for (const job of found.rows) results.push({ id: job.id, result: await settleOne(job) });
    return { checked: found.rowCount, results };
  }

  return Object.freeze({ runOnce });
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_required');
  if (process.env.AI_PROVIDER_MODE !== 'enabled') {
    console.log('AI_PROVIDER_MODE is not enabled; reconciler will exit without contacting Runpod.');
    return;
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false' ? { rejectUnauthorized: false } : undefined,
  });
  try {
    const reconciler = createReconciler({ pool, provider: createRunpodClient() });
    const result = await reconciler.runOnce();
    console.log(JSON.stringify(result));
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch(error => { console.error('FramePilot reconciler failed:', error.message); process.exitCode = 1; });
}

module.exports = { createReconciler };
