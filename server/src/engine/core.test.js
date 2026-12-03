'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {creditsForVideo,createGenerationPlan,transitionJob,settleCredits,createRuntimeContract}=require('./core');
test('one credit per final output second',()=>{assert.equal(creditsForVideo(1),1);assert.equal(creditsForVideo(30),30);assert.equal(creditsForVideo(30.2),31);assert.throws(()=>creditsForVideo(0),RangeError)});
test('generation plan validates scenes and reserves target credits',()=>{const p=createGenerationPlan({projectId:'p1',scenes:[{seconds:5,prompt:'A cinematic street'},{seconds:7,prompt:'A close-up'}]});assert.equal(p.durationSeconds,12);assert.equal(p.creditReservation,12);assert.equal(p.scenes[1].order,1);assert.throws(()=>createGenerationPlan({scenes:[{seconds:4,prompt:''}]}),TypeError)});
test('job lifecycle blocks illegal transitions and requires output asset',()=>{const q={id:'j1',status:'queued'},r=transitionJob(q,'running');assert.equal(r.status,'running');assert.throws(()=>transitionJob(r,'succeeded'),/output asset/);assert.equal(transitionJob(r,'succeeded',{outputAssetId:'a1'}).status,'succeeded');assert.throws(()=>transitionJob({id:'j2',status:'succeeded'},'running'),/Illegal/)});
test('failed generation refunds reserved credits; success settles actual duration',()=>{assert.deepEqual(settleCredits(30,0,false),{charged:0,refunded:30});assert.deepEqual(settleCredits(30,28.2,true),{charged:29,refunded:1});assert.throws(()=>settleCredits(20,21,true),/exceeds reserved/)});
test('runtime is a FramePilot-owned contract',()=>{const r=createRuntimeContract({generateImage:async()=>({}),generateVideo:async()=>({}),capabilities:()=>({local:true})});assert.deepEqual(r.capabilities,{local:true});assert.throws(()=>createRuntimeContract({}),/must implement/)});
