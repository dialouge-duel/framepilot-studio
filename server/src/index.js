require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const crypto = require('node:crypto');
const { createRunpodClient } = require('./providers/runpod');
const { listModels, isModelAvailable, validateGenerationOutput } = require('./engine/model-catalog');

const app = express();
const port = Number(process.env.PORT || 8787);
const billingEnabled = process.env.BILLING_MODE === 'enabled';
const aiEnabled = process.env.AI_PROVIDER_MODE === 'enabled';
const isLocalDatabase = process.env.DATABASE_URL && /(localhost|127\.0\.0\.1)(:\d+)?\//i.test(process.env.DATABASE_URL);
const databaseSsl = !process.env.DATABASE_URL || isLocalDatabase ? false : { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: databaseSsl }) : null;

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:5500').split(',').map(x => x.trim()), credentials: true }));
app.use('/api/webhooks/razorpay', express.raw({ type: 'application/json' }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

// Public, read-only model catalogue. It never exposes credentials or enables a provider.
app.get('/api/models', (req,res)=>res.json({models:listModels(),generationEnabled:aiEnabled}));

const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const ready = (req,res,next) => { if (!pool) return res.status(503).json({ error: 'database_not_configured', message: 'Set DATABASE_URL on the server to enable accounts and wallets.' }); next(); };
const auth = asyncRoute(async (req,res,next) => {
 const token = (req.headers.authorization || '').replace(/^Bearer\s+/i,'');
 if (!token) return res.status(401).json({error:'authentication_required'});
 try { req.user = jwt.verify(token, process.env.JWT_SECRET, { issuer:'framepilot-studio', algorithms:['HS256'] }); next(); }
 catch { return res.status(401).json({error:'invalid_token'}); }
});
const signToken = user => jwt.sign({ sub:user.id, email:user.email }, process.env.JWT_SECRET, { expiresIn:'7d', issuer:'framepilot-studio' });

app.get('/api/health', (req,res) => res.json({ ok:true, service:'framepilot-api', billingEnabled, aiEnabled, databaseConfigured:!!pool }));
app.get('/api/billing/catalog', (req,res) => res.json({
 currency:'INR',
 products:[{id:'creator_monthly',name:'Creator Monthly',amount:39900,interval:'month',active:false,availability:'preview_only'}],
 welcomeCredits:50,
 topups:[],
 notice:'Catalog preview only. Checkout and credit grants are disabled until verified server configuration and explicit launch approval.'
}));

app.post('/api/auth/register', ready, asyncRoute(async (req,res) => {
 const input = z.object({email:z.string().email().max(254),password:z.string().min(12).max(128)}).safeParse(req.body);
 if (!input.success) return res.status(400).json({error:'invalid_input',details:input.error.issues.map(x=>({path:x.path,message:x.message}))});
 const email=input.data.email.toLowerCase().trim();
 const hash=await bcrypt.hash(input.data.password,12);
 const client=await pool.connect();
 try {
  await client.query('begin');
  const user=await client.query('insert into users(email,password_hash) values($1,$2) returning id,email,email_verified_at,created_at',[email,hash]);
  await client.query('insert into wallets(user_id,available,reserved) values($1,0,0)',[user.rows[0].id]);
  await client.query('select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',[user.rows[0].id,'welcome_grant',50,0,'signup',user.rows[0].id,'welcome-50:'+user.rows[0].id,'50 welcome credits for new account']);
  await client.query('commit');
  res.status(201).json({user:user.rows[0],token:signToken(user.rows[0]),wallet:{available:50,reserved:0},welcomeGrant:{credits:50,status:'granted'},videoLimitSeconds:30});
 } catch(e) { await client.query('rollback'); if(e.code==='23505')return res.status(409).json({error:'email_already_registered'}); throw e; }
 finally { client.release(); }
}));

app.post('/api/auth/login', ready, asyncRoute(async(req,res)=>{
 const input=z.object({email:z.string().email(),password:z.string().min(1)}).safeParse(req.body);
 if(!input.success)return res.status(400).json({error:'invalid_input'});
 const q=await pool.query('select id,email,password_hash,email_verified_at from users where email=$1',[input.data.email.toLowerCase().trim()]);
 if(!q.rowCount || !(await bcrypt.compare(input.data.password,q.rows[0].password_hash)))return res.status(401).json({error:'invalid_credentials'});
 const u=q.rows[0];res.json({user:{id:u.id,email:u.email,emailVerified:!!u.email_verified_at},token:signToken(u)});
}));

app.get('/api/wallet', ready, auth, asyncRoute(async(req,res)=>{
 const q=await pool.query('select available,reserved,updated_at from wallets where user_id=$1',[req.user.sub]);
 if(!q.rowCount)return res.status(404).json({error:'wallet_not_found'});
 res.json({wallet:q.rows[0],welcomeGrant:{credits:50,status:'one_time_signup_grant'},videoLimitSeconds:30,creditPolicy:'1 credit per generated video second'});
}));

app.post('/api/billing/checkout', ready, auth, asyncRoute(async(req,res)=>{
 if(!billingEnabled)return res.status(503).json({error:'billing_disabled',message:'Checkout is disabled. No payments can be taken.'});
 if(!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET)return res.status(503).json({error:'payment_provider_not_configured'});
 return res.status(501).json({error:'checkout_not_implemented',message:'Do not enable billing until webhook verification and reconciliation are completed.'});
}));

app.post('/api/webhooks/razorpay', asyncRoute(async(req,res)=>{
 if(!billingEnabled || !process.env.RAZORPAY_WEBHOOK_SECRET)return res.status(503).json({error:'billing_disabled'});
 const signature=req.headers['x-razorpay-signature'];
 const expected=crypto.createHmac('sha256',process.env.RAZORPAY_WEBHOOK_SECRET).update(req.body).digest('hex');
 const a=Buffer.from(String(signature||''));const b=Buffer.from(expected);
 if(a.length!==b.length || !crypto.timingSafeEqual(a,b))return res.status(400).json({error:'invalid_signature'});
 return res.status(501).json({error:'webhook_processing_not_implemented'});
}));

app.post('/api/generation/quote', ready, auth, (req,res)=>{
 if(!aiEnabled)return res.status(503).json({error:'generation_disabled',message:'No AI provider is connected. No credits will be deducted.'});
 if(!isModelAvailable('wan2.2-ti2v-5b'))return res.status(503).json({error:'model_unavailable',message:'No production-verified video model is connected. No credits will be deducted.'});
 const input=z.object({prompt:z.string().trim().min(1).max(12000),seconds:z.number().int().min(1).max(5),aspectRatio:z.enum(['9:16','16:9','1:1']).default('9:16')}).safeParse(req.body);
 if(!input.success)return res.status(400).json({error:'invalid_input'});
 res.json({credits:input.data.seconds,seconds:input.data.seconds,model:'Wan2.2-TI2V-5B',notice:'Quote only; credits are reserved only when a job is submitted.'});
});
const runpod = () => createRunpodClient();
async function releaseReservation(client, userId, jobId, credits, description) {
 await client.query('select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',
  [userId,'release',credits,-credits,'generation_job',jobId,'job-release:'+jobId,description]);
}
app.post('/api/generation/jobs', ready, auth, asyncRoute(async(req,res)=>{
 if(!aiEnabled)return res.status(503).json({error:'generation_disabled',message:'Hosted generation is disabled. No credits will be deducted.'});
 if(!isModelAvailable('wan2.2-ti2v-5b'))return res.status(503).json({error:'model_unavailable',message:'No production-verified video model is connected. No credits will be reserved.'});
 let provider;
 try { provider=runpod(); } catch { return res.status(503).json({error:'provider_not_configured'}); }
 const parsed=z.object({prompt:z.string().trim().min(1).max(12000),seconds:z.number().int().min(1).max(5),aspectRatio:z.enum(['9:16','16:9','1:1']).default('9:16'),idempotencyKey:z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/)}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:'invalid_input'});
 const {prompt,seconds,aspectRatio,idempotencyKey}=parsed.data, credits=seconds;
 const client=await pool.connect(); let job;
 try {
  await client.query('begin');
  const prior=await client.query('select id,status,quote_credits from generation_jobs where user_id=$1 and idempotency_key=$2',[req.user.sub,idempotencyKey]);
  if(prior.rowCount){await client.query('commit');return res.status(200).json({job:{id:prior.rows[0].id,status:prior.rows[0].status,credits:prior.rows[0].quote_credits},idempotentReplay:true});}
  const wallet=await client.query('select available from wallets where user_id=$1 for update',[req.user.sub]);
  if(!wallet.rowCount || wallet.rows[0].available<credits){await client.query('rollback');return res.status(402).json({error:'insufficient_credits',required:credits,available:wallet.rowCount?wallet.rows[0].available:0});}
  const inserted=await client.query("insert into generation_jobs(user_id,job_type,provider,model,quote_credits,reserved_credits,status,idempotency_key,prompt,requested_seconds,aspect_ratio) values($1,'video','runpod','Wan2.2-TI2V-5B',$2,$2,'queued',$3,$4,$5,$6) returning id",[req.user.sub,credits,idempotencyKey,prompt,seconds,aspectRatio]);
  job=inserted.rows[0];
  await client.query('select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',
   [req.user.sub,'reserve',-credits,credits,'generation_job',job.id,'job-reserve:'+job.id,'Reserve credits for video generation']);
  await client.query('commit');
 } catch(e){await client.query('rollback');if(e.code==='23505')return res.status(409).json({error:'idempotency_conflict'});throw e;}
 finally{client.release();}
 try {
  const submitted=await provider.submit({prompt,seconds,aspectRatio,requestId:job.id});
  try {
   await pool.query("update generation_jobs set provider_job_id=$1,provider_status=$2,updated_at=now() where id=$3",
    [submitted.providerJobId,submitted.providerStatus,job.id]);
  } catch (persistError) {
   // Keep the provider ID in a best-effort recovery write. Never release the
   // reservation after a provider has acknowledged the request.
   try {
    await pool.query("update generation_jobs set provider_job_id=$1,provider_status=$2,status='reconciling',error_code='provider_ack_persistence_failed',updated_at=now() where id=$3",
     [submitted.providerJobId,submitted.providerStatus,job.id]);
   } catch (recoveryError) {
    console.error('generation_provider_ack_recovery_failed', { jobId: job.id, message: recoveryError.message });
   }
   throw persistError;
  }
  return res.status(202).json({job:{id:job.id,status:'queued',creditsReserved:credits}});
 } catch(e) {
  // A network error may happen after Runpod accepted the request. Keep the
  // reservation and mark for reconciliation rather than issuing a false refund.
  await pool.query("update generation_jobs set status='reconciling',error_code=$1,updated_at=now() where id=$2",
   [e.message === 'runpod_not_configured' ? 'provider_not_configured_after_reservation' : 'provider_submission_ambiguous',job.id]);
  return res.status(202).json({job:{id:job.id,status:'reconciling',creditsReserved:credits},notice:'Submission is being reconciled; reserved credits have not been charged or released.'});
 }
}));
app.get('/api/generation/jobs/:id', ready, auth, asyncRoute(async(req,res)=>{
 const found=await pool.query("select id,user_id,status,quote_credits,reserved_credits,provider_job_id,provider_status,output_storage_key,output_duration_seconds,case when download_url_expires_at > now() then download_url else null end as download_url,(download_url is not null and download_url_expires_at <= now()) as download_url_expired,download_url_expires_at,error_code from generation_jobs where id=$1 and user_id=$2",[req.params.id,req.user.sub]);
 if(!found.rowCount)return res.status(404).json({error:'job_not_found'});
 const job=found.rows[0];
 if(!aiEnabled || !job.provider_job_id || ['succeeded','failed','cancelled'].includes(job.status))return res.json({job});
 let result;
 try{result=await runpod().getStatus(job.provider_job_id);}catch{return res.status(502).json({error:'provider_status_unavailable',job:{id:job.id,status:job.status}});}
 const c=await pool.connect();
 try{
  await c.query('begin');
  const locked=await c.query('select * from generation_jobs where id=$1 and user_id=$2 for update',[job.id,req.user.sub]);
  const current=locked.rows[0];
  if(['succeeded','failed','cancelled'].includes(current.status)){await c.query('commit');const terminal=await pool.query("select id,status,quote_credits,reserved_credits,output_duration_seconds,case when download_url_expires_at > now() then download_url else null end as download_url,(download_url is not null and download_url_expires_at <= now()) as download_url_expired,download_url_expires_at,error_code from generation_jobs where id=$1",[job.id]);return res.json({job:terminal.rows[0]});}
  if(result.status==='running'||result.status==='queued'){
   await c.query('update generation_jobs set status=$1,provider_status=$2,updated_at=now() where id=$3',[result.status,result.status,job.id]);
  } else if(result.status==='failed'){
   await releaseReservation(c,req.user.sub,job.id,current.reserved_credits,'Generation failed; reserved credits refunded');
   await c.query("update generation_jobs set status='failed',provider_status='FAILED',reserved_credits=0,error_code='provider_generation_failed',completed_at=now(),updated_at=now() where id=$1",[job.id]);
  } else if(result.status==='succeeded'){
   const out=result.output, actual=Number(out.durationSeconds), charged=Math.ceil(actual);
   if(!validateGenerationOutput(out,current.requested_seconds)||charged>current.reserved_credits)throw new Error('provider_output_validation_failed');
   const refund=current.reserved_credits-charged;
   await c.query('select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',[req.user.sub,'consume',0,-charged,'generation_job',job.id,'job-consume:'+job.id,'Settle generated video credits']);
   if(refund>0)await c.query('select framepilot_apply_credit_entry($1,$2,$3,$4,$5,$6,$7,$8)',[req.user.sub,'release',refund,-refund,'generation_job',job.id,'job-release-unused:'+job.id,'Refund unused reserved credits']);
   await c.query("update generation_jobs set status='succeeded',provider_status='COMPLETED',output_storage_key=$1,output_duration_seconds=$2,download_url=$3,download_url_expires_at=now()+($4::int * interval '1 second'),reserved_credits=0,completed_at=now(),updated_at=now() where id=$5",[out.storage.key,actual,out.downloadUrl,Number(out.downloadUrlExpiresInSeconds||3600),job.id]);
  }
  await c.query('commit');
 }catch(e){await c.query('rollback');if(e.message==='provider_output_validation_failed')return res.status(502).json({error:'provider_output_validation_failed'});throw e;}finally{c.release();}
 const updated=await pool.query("select id,status,quote_credits,reserved_credits,output_duration_seconds,case when download_url_expires_at > now() then download_url else null end as download_url,(download_url is not null and download_url_expires_at <= now()) as download_url_expired,download_url_expires_at,error_code from generation_jobs where id=$1",[job.id]);
 res.json({job:updated.rows[0]});
}));

app.use((err,req,res,next)=>{const requestId=crypto.randomUUID();console.error('framepilot_api_error',{requestId,method:req.method,path:req.path,error:err?.name||'Error',code:err?.code||'unknown'});res.status(500).json({error:'internal_error',requestId});});
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
 console.error('JWT_SECRET must be set to a random value of at least 32 characters.');
 process.exit(1);
}
app.listen(port,()=>console.log('FramePilot API listening on '+port));
