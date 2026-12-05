import {mkdirSync,writeFileSync,renameSync,readFileSync,existsSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {ServiceError} from './rewards.mjs';

// Replay bytes live separately from players.json so account writes do not clone them.
export function createVerificationJobs({dir,getStore,commit,verify,onVerified=async()=>{}}){
 const directory=join(dir,'replays');mkdirSync(directory,{recursive:true,mode:0o700});
 const queue=[],scheduled=new Set();let running=false;
 async function drain(){
  if(running)return;running=true;
  try{while(queue.length){
   const id=queue.shift();
   try{
    const game=getStore().games[id];if(!game||game.verified)continue;
    commit(()=>{getStore().games[id].verification={state:'processing',updatedAt:Date.now()}});
    const replay=JSON.parse(readFileSync(join(directory,id+'.json'),'utf8'));
    const result=await verify(game.seed,replay.inputs);
    if(!Number.isSafeInteger(result.score)||result.score<0)throw new ServiceError(400,'The verified score is invalid.');
    commit(()=>{const current=getStore().games[id],player=getStore().players[current.player];
     current.score=result.score;current.verified=true;current.replayHash=replay.hash;current.finishedAt=Date.now();current.verification={state:'verified',updatedAt:Date.now()};
     if(result.inputReview?.flags.length)current.reviewFlags=result.inputReview.flags;
     if(!player.bestVerified||result.score>player.best){player.best=result.score;player.bestAt=current.finishedAt;player.bestVerified=true}
    });
    console.info(JSON.stringify({event:'game-score-verified',gameId:id,score:result.score,playerBest:getStore().players[game.player].best}));
    if(result.inputReview)console.info(JSON.stringify({event:'game-input-review',gameId:id,score:result.score,...result.inputReview,touchGrid:replay.touchGrid}));
    unlinkSync(join(directory,id+'.json'));
    try{await onVerified(id)}catch{console.warn(JSON.stringify({event:'reward-credit-pending',gameId:id}))}
   }catch(error){
    if(getStore().games[id]&&!getStore().games[id].verified)commit(()=>{getStore().games[id].verification={state:'failed',retryable:error.status!==400,message:error.status===400?error.message:'Verification could not finish. Your submitted game is retained; please retry.',updatedAt:Date.now()}});
    console.warn(JSON.stringify({event:'game-verification-failed',gameId:id,status:error.status||503}));
   }finally{scheduled.delete(id)}
  }}finally{running=false}
 }
 function schedule(id){if(!scheduled.has(id)){scheduled.add(id);queue.push(id);void drain()}}
 function submit(id,inputs,hash,touchGrid){
  const game=getStore().games[id];
  if(game.submittedHash&&game.submittedHash!==hash)throw new ServiceError(409,'This game was submitted with different controls.');
  if(game.verified)return;
  if(scheduled.has(id))return;
  if(scheduled.size>=50)throw new ServiceError(503,'Verification is busy. Please retry shortly.');
  const file=join(directory,id+'.json');
  if(existsSync(file)&&JSON.parse(readFileSync(file,'utf8')).hash!==hash)throw new ServiceError(409,'This game was submitted with different controls.');
  if(!existsSync(file)){writeFileSync(file+'.tmp',JSON.stringify({inputs,hash,touchGrid}),{mode:0o600});renameSync(file+'.tmp',file)}
  commit(()=>{game.submittedAt??=Date.now();game.submittedHash=hash;game.verification={state:'queued',updatedAt:Date.now()}});schedule(id);
 }
 function resume(){for(const [id,g] of Object.entries(getStore().games))if(!g.verified&&g.submittedHash&&['queued','processing'].includes(g.verification?.state))schedule(id)}
 return {submit,resume};
}
