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
