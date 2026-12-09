import test from 'node:test';import assert from 'node:assert/strict';
import {indexNowPayload,indexNowKey,indexingTags,authorizedSubmission,submitIndexNow} from '../indexing.mjs';
const env={INDEXNOW_KEY:'fixture-key-123',INDEXING_ADMIN_SECRET:'fixture-secret'};
test('verification tags are escaped, optional and never contain indexing admin secret',()=>{assert.equal(indexingTags({}),'');const tags=indexingTags({...env,GOOGLE_SITE_VERIFICATION:'"><script>',BING_SITE_VERIFICATION:'bing-value'});assert.doesNotMatch(tags,/<script>/);assert.match(tags,/msvalidate.01/);assert.doesNotMatch(tags,/fixture-secret/);});
test('IndexNow key validation and constant-time authorization',()=>{assert.equal(indexNowKey({INDEXNOW_KEY:'../../evil'}),null);assert.equal(authorizedSubmission('fixture-secret',env),true);assert.equal(authorizedSubmission('wrong',env),false);assert.equal(authorizedSubmission('',{}),false);});
test('IndexNow rejects offsite, query, fragment and credential URLs',()=>{
 for(const url of ['https://evil.invalid/','https://sofacet.com/?x=1','https://sofacet.com/#x','https://user@sofacet.com/'])assert.throws(()=>indexNowPayload([url],{env}));assert.throws(()=>indexNowPayload([],{env}));assert.equal(indexNowPayload(['https://sofacet.com/about','https://sofacet.com/about'],{env}).urlList.length,1);
});
test('IndexNow never sends without explicit enable flag; accepted response and errors handled',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return {status:202}};await assert.rejects(submitIndexNow(['https://sofacet.com/'],{env,fetcher}));assert.equal(calls,0);const r=await submitIndexNow(['https://sofacet.com/'],{env:{...env,INDEXNOW_SUBMISSIONS_ENABLED:'true'},fetcher});assert.equal(r.accepted,true);assert.equal(calls,1);
});
