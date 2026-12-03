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
  await client.query('commit');
  // Welcome credits are intentionally withheld until email verification exists.
  res.status(201).json({user:user.rows[0],token:signToken(user.rows[0]),wallet:{available:0,reserved:0},notice:'Account created. Email verification and welcome-credit activation are not enabled in this beta.'});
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
 res.json({wallet:q.rows[0],welcomeGrant:{credits:50,status:'withheld_until_email_verification'}});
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
 res.status(501).json({error:'generation_pricing_not_configured'});
});
app.post('/api/generation/jobs', ready, auth, (req,res)=>res.status(503).json({error:'generation_disabled',message:'Generation orchestration is not enabled.'}));
app.get('/api/generation/jobs/:id', ready, auth, (req,res)=>res.status(503).json({error:'generation_disabled'}));

app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:'internal_error',requestId:crypto.randomUUID()});});
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
 console.error('JWT_SECRET must be set to a random value of at least 32 characters.');
 process.exit(1);
}
app.listen(port,()=>console.log('FramePilot API listening on '+port));
