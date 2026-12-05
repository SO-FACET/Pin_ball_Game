import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createVerificationJobs} from '../verification-jobs.mjs';
const until=async predicate=>{for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5))}throw Error('Job did not settle')};
test('replay is durable before verification; retries deduplicate and credits follow verification',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'coin-job-'));let release,calls=0,awards=0;
 const store={players:{p:{}},games:{g:{player:'p',seed:123}}};
 const inputReview={version:1,flags:['regular_left_flipper']};
 const jobs=createVerificationJobs({dir,getStore:()=>store,commit:f=>f(),verify:async()=>{calls++;await new Promise(r=>release=r);return {score:199000,inputReview}},onVerified:async()=>{awards++}});
 try{
  jobs.submit('g',[[0,100]],'hash');assert.ok(existsSync(join(dir,'replays/g.json')));assert.equal(store.games.g.verified,undefined);
  jobs.submit('g',[[0,100]],'hash');assert.equal(calls,1);assert.equal(awards,0);
  assert.throws(()=>jobs.submit('g',[[1,100]],'other'),e=>e.status===409);
  release();await until(()=>awards===1);assert.equal(store.games.g.score,199000);assert.equal(store.players.p.best,199000);
  assert.deepEqual(store.games.g.reviewFlags,inputReview.flags);
  jobs.submit('g',[[0,100]],'hash');assert.equal(calls,1);assert.equal(awards,1);assert.equal(existsSync(join(dir,'replays/g.json')),false);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('pending replay resumes after restart and temporary failures retain replay for retry',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'coin-restart-'));const store={players:{p:{}},games:{g:{player:'p',seed:1}}};let fail=true;
 const opts={dir,getStore:()=>store,commit:f=>f(),verify:async()=>{if(fail)throw Error('temporary');return {score:1000}}};
 try{
  const jobs=createVerificationJobs(opts);jobs.submit('g',[[0,100]],'hash');await until(()=>store.games.g.verification.state==='failed');
  assert.equal(store.games.g.verification.retryable,true);assert.ok(existsSync(join(dir,'replays/g.json')));
  store.games.g.verification.state='processing';fail=false;createVerificationJobs(opts).resume();await until(()=>store.games.g.verified);
  assert.equal(store.players.p.best,1000);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
