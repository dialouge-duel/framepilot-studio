'use strict';

const JOB_STATES = Object.freeze(['queued','running','succeeded','failed','cancelled']);
const TERMINAL = new Set(['succeeded','failed','cancelled']);
const WELCOME_CREDITS = 50;
const MAX_VIDEO_SECONDS = 30;

function creditsForVideo(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > MAX_VIDEO_SECONDS) throw new RangeError('A generated video must be between 1 and 30 seconds.');
  return Math.ceil(seconds);
}
function createGenerationPlan(input) {
  if (!input || !Array.isArray(input.scenes) || input.scenes.length < 1 || input.scenes.length > 100) throw new TypeError('A project must contain between 1 and 100 scenes.');
  const scenes = input.scenes.map((scene,index) => {
    const seconds=Number(scene.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 60) throw new RangeError('Each scene must be between 0 and 60 seconds.');
    const prompt=String(scene.prompt||'').trim();
    if (!prompt || prompt.length>12000) throw new TypeError('Every scene needs a prompt of up to 12000 characters.');
    return {id:String(scene.id||'scene-'+(index+1)),order:index,seconds,prompt,referenceAssetIds:Array.isArray(scene.referenceAssetIds)?scene.referenceAssetIds.map(String).slice(0,12):[],revision:Math.max(0,Number(scene.revision)||0)};
  });
  const durationSeconds=scenes.reduce((sum,scene)=>sum+scene.seconds,0);
  return Object.freeze({projectId:String(input.projectId||''),aspectRatio:['9:16','16:9','1:1'].includes(input.aspectRatio)?input.aspectRatio:'9:16',scenes,durationSeconds,creditReservation:creditsForVideo(durationSeconds)});
}
function transitionJob(job,nextState,patch={}) {
  if(!job||!JOB_STATES.includes(job.status)||!JOB_STATES.includes(nextState))throw new TypeError('Invalid generation job state.');
  const allowed={queued:new Set(['running','cancelled','failed']),running:new Set(['succeeded','failed','cancelled']),succeeded:new Set(),failed:new Set(),cancelled:new Set()};
  if(!allowed[job.status].has(nextState))throw new Error('Illegal generation job transition: '+job.status+' -> '+nextState);
  if(nextState==='succeeded'&&!patch.outputAssetId)throw new Error('A successful job must reference an output asset.');
  return Object.freeze({...job,...patch,status:nextState,updatedAt:new Date().toISOString()});
}
function settleCredits(reservedCredits,actualDurationSeconds,succeeded) {
  if(!Number.isInteger(reservedCredits)||reservedCredits<0)throw new RangeError('Invalid reserved credit amount.');
  if(!succeeded)return {charged:0,refunded:reservedCredits};
  const charged=creditsForVideo(actualDurationSeconds);
  if(charged>reservedCredits)throw new Error('Actual output exceeds reserved credits; request an additional reservation before settlement.');
  return {charged,refunded:reservedCredits-charged};
}
function createRuntimeContract(runtime) {
  if(!runtime||typeof runtime.generateImage!=='function'||typeof runtime.generateVideo!=='function')throw new TypeError('A FramePilot model runtime must implement generateImage and generateVideo.');
  return Object.freeze({generateImage:(request,signal)=>runtime.generateImage(request,signal),generateVideo:(request,signal)=>runtime.generateVideo(request,signal),capabilities:typeof runtime.capabilities==='function'?runtime.capabilities():{}});
}
module.exports={JOB_STATES,TERMINAL,WELCOME_CREDITS,MAX_VIDEO_SECONDS,creditsForVideo,createGenerationPlan,transitionJob,settleCredits,createRuntimeContract};
