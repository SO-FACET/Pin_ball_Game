import {randomUUID} from 'node:crypto';
import {OUTAGE_START,OUTAGE_END} from './outage-recovery.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function claimInput(data) {
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!['gameId','supportReference'].includes(k)))throw Error('Submit a game ID and support reference only.');
 if(data.gameId!==undefined&&typeof data.gameId!=='string'||typeof data.supportReference!=='string')throw Error('Enter a valid game ID and support reference.');
 const gameId=data.gameId?.trim()||null, reference=data.supportReference.trim();
 if(gameId&&!uuid.test(gameId))throw Error('Enter the game ID from your original score screen.');
 if(typeof reference!=='string'||!/^[-a-zA-Z0-9 /:.#_]{8,160}$/.test(reference))throw Error('Enter your support case reference (8–160 characters). Do not include passwords or OTPs.');
 return {gameId,supportReference:reference};
}
export function queueOutageClaim(store,customerId,playerId,input,now) {
 store.outageClaims??={};
 const previous=Object.values(store.outageClaims).find(c=>c.customerId===customerId);
 if(previous)return previous; // One durable incident case per verified customer, including across browsers.
 const id=randomUUID();
 const claim={id,customerId,playerId,...input,createdAt:now,phoneVerifiedAt:now,status:'pending_review'};
 store.outageClaims[id]=claim;
 return claim;
}
export function publicClaim(claim){return claim?{id:claim.id,status:claim.status,createdAt:claim.createdAt}:null;}
// Operations-only proposal builder. A proposal is NOT approval or proof of ownership.
export function proposeClaimRecovery(store,claimId,gameId,{reviewer,evidenceReference,displayName}){
 const c=store.outageClaims?.[claimId],g=store.games?.[gameId];
 if(!c||c.status!=='pending_review')throw Error('Pending claim not found.');
 if(typeof reviewer!=='string'||!reviewer.trim()||typeof evidenceReference!=='string'||evidenceReference.trim().length<8)throw Error('Independent reviewer and ownership evidence are required.');
 if(!/^cus_[0-9A-Z]+$/.test(c.customerId))throw Error('Invalid customer identity.');
 if(!g||g.verified!==true||!Number.isSafeInteger(g.score)||g.score<10||!Number.isFinite(g.finishedAt)||g.finishedAt<OUTAGE_START||g.finishedAt>OUTAGE_END)throw Error('Retained verified outage game required.');
 if([g.rewardCustomer,g.rewardRequestedCustomer,g.startedByCustomer,store.players[g.player]?.profile?.customerId].some(id=>id&&id!==c.customerId))throw Error('Game is owned or reserved by another customer.');
 if(typeof displayName!=='string'||! /^[\p{L}\p{M} .’'-]{1,60}$/u.test(displayName))throw Error('Approved public name required.');
 const ledger=store.rewardAccounts?.[c.customerId];
 if(ledger?.pending)throw Error('Reconcile pending credit before preparing a support adjustment.');
 const delta=Math.max(0,Math.floor(g.score/10)-(ledger?.creditedUnits||0));
 return {claimId,gameId,reviewer:reviewer.trim(),evidenceReference:evidenceReference.trim(),creditAlreadyCovered:delta===0,
  plan:{customerId:c.customerId,score:g.score,maxCredit:delta,support:{caseId:'outage-'+c.id,playedAt:g.finishedAt,displayName}}};
}
