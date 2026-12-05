import test from 'node:test';import assert from 'node:assert/strict';
import {claimInput,queueOutageClaim,publicClaim,proposeClaimRecovery} from '../outage-claims.mjs';
import {OUTAGE_START} from '../outage-recovery.mjs';
const gid='ab001122-0000-4000-8000-001122334455';
test('claims reject client scores/customer selection, bad types and oversized evidence',()=>{
 for(const data of [null,[],{score:199000,supportReference:'case-1234'},{customerId:'cus_X',supportReference:'case-1234'},{gameId:2,supportReference:'case-1234'},{gameId:'bad',supportReference:'case-1234'},{supportReference:'x'.repeat(161)},{supportReference:'https://host/?token=secret'}])assert.throws(()=>claimInput(data));
 assert.deepEqual(claimInput({supportReference:'case-1234'}),{gameId:null,supportReference:'case-1234'});
});
test('durable incident cases deduplicate across browsers without crediting or changing score ownership',()=>{
 const s={players:{},games:{},rewardAccounts:{}};const a=queueOutageClaim(s,'cus_A','browser',claimInput({supportReference:'case-1234'}),10);
 assert.equal(queueOutageClaim(s,'cus_A','different',{supportReference:'other'},20),a);
 const restored=JSON.parse(JSON.stringify(s));assert.deepEqual(publicClaim(restored.outageClaims[a.id]),{id:a.id,status:'pending_review',createdAt:10});
 assert.deepEqual(s.rewardAccounts,{});assert.equal(publicClaim(a).customerId,undefined);assert.equal(publicClaim(a).supportReference,undefined);
});
function fixture(){const s={players:{guest:{}},games:{[gid]:{player:'guest',verified:true,score:199000,finishedAt:OUTAGE_START}},rewardAccounts:{}};const c=queueOutageClaim(s,'cus_ABC','browser',{supportReference:'case-1234'},20);return {s,c,e:{reviewer:'Support reviewer',evidenceReference:'verified-support-case-1234',displayName:'Test P.'}};}
test('operations proposal uses retained server score, never a claimant score, and is read-only',()=>{
 const {s,c,e}=fixture();const before=JSON.stringify(s);const p=proposeClaimRecovery(s,c.id,gid,e);assert.equal(p.plan.score,199000);assert.equal(p.plan.maxCredit,19900);assert.equal(JSON.stringify(s),before);
 s.rewardAccounts.cus_ABC={creditedUnits:19900};assert.equal(proposeClaimRecovery(s,c.id,gid,e).creditAlreadyCovered,true);
});
test('missing evidence, unverified games and conflicting existing owners block proposals',()=>{
 for(const patch of [{verified:false},{rewardCustomer:'cus_OTHER'},{rewardRequestedCustomer:'cus_OTHER'},{startedByCustomer:'cus_OTHER'},{finishedAt:0}]){const {s,c,e}=fixture();Object.assign(s.games[gid],patch);assert.throws(()=>proposeClaimRecovery(s,c.id,gid,e));}
 const {s,c,e}=fixture();assert.throws(()=>proposeClaimRecovery(s,c.id,gid,{...e,evidenceReference:''}));s.players.guest.profile={customerId:'cus_OTHER'};assert.throws(()=>proposeClaimRecovery(s,c.id,gid,e));
});
