import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPublisher,publishedFingerprints} from '../indexnow-publisher.mjs';
test('automatic publisher is opt-in, retries failures, persists accepted hashes and detects edits/deletions',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'indexnow-test-'));let calls=0,fail=true,current={'https://sofacet.com/faq':'a'};
 const env={INDEXNOW_AUTOPUBLISH:'true',INDEXNOW_SUBMISSIONS_ENABLED:'true',INDEXNOW_KEY:'fixture-publish-key'};
 const options={directory,env,fingerprints:async()=>current,submit:async urls=>{calls++;if(fail)throw Error('offline');return {count:urls.length};}};
 try{
  assert.deepEqual(await createPublisher({...options,env:{}})(),{skipped:true});assert.equal(calls,0);
  const publish=createPublisher(options);await assert.rejects(publish());await assert.rejects(readFile(join(directory,'indexnow-published.json')));
  fail=false;assert.equal((await publish()).submitted,1);assert.equal((await publish()).submitted,0);
  current={'https://sofacet.com/about':'b'};assert.equal((await publish()).submitted,2);assert.equal(calls,3);
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('publish candidates exclude pending editorial pages, private screens and deferred products',async()=>{
 const hashes=await publishedFingerprints();assert.ok(hashes['https://sofacet.com/faq']);assert.ok(hashes['https://sofacet.com/shipping']);
 for(const url of Object.keys(hashes))assert.doesNotMatch(url,/\/(?:press|journal|verify|my-coins|products)(?:\/|$)/);
});
