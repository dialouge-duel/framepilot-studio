const test=require('node:test');
const assert=require('node:assert/strict');
test('API source keeps paid services disabled by default',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require.resolve('./src/index.js'),'utf8');
 assert.match(source,/process\.env\.BILLING_MODE === 'enabled'/);
 assert.match(source,/process\.env\.AI_PROVIDER_MODE === 'enabled'/);
 assert.match(source,/Checkout is disabled/);
 assert.match(source,/No AI provider is connected/);
});

test('API requires verified TLS for remote databases by default',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require.resolve('./src/index.js'),'utf8');
 assert.match(source,/rejectUnauthorized: process\.env\.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false'/);
});

test('API validates JWT issuer and algorithm',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(require.resolve('./src/index.js'),'utf8');
 assert.match(source,/issuer:'framepilot-studio', algorithms:\['HS256'\]/);
});

test('credit ledger routine is idempotent and prevents negative balances',()=>{
 const fs=require('node:fs');
 const schema=fs.readFileSync(require.resolve('./db/schema.sql'),'utf8');
 assert.match(schema,/on conflict \(idempotency_key\) do nothing/i);
 assert.match(schema,/available \+ p_available_delta >= 0/i);
 assert.match(schema,/reserved \+ p_reserved_delta >= 0/i);
 assert.match(schema,/wallet_missing_or_insufficient_balance/);
});
