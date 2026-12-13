import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const source=readFileSync(new URL('../game-source/src/leaderboard.ts',import.meta.url),'utf8');
const flow=source.slice(source.indexOf(' async function refresh(){'),source.indexOf(' retry.onclick='));
function fixture(code,{submit=async()=>{},player={member:true}}={}){
 const save={hidden:true},status={},retry={},rows={setAttribute(){},removeAttribute(){}};
 const calls=[],joins=[],painted=[];
 const run={id:'verified-run',ended:true,submitted:true,score:12500};
 const context={Error,Date,revision:0,run,player,status,retry,rows,summary:{},document:{getElementById:()=>save},
  setBrandText:(node,text)=>{node.textContent=text},refreshPlayer:async()=>{},submit,formatPoints:score=>String(score),rewardFromPoints:()=>1250,resultHeadline:()=>'',
  request:async(url)=>{calls.push(url);if(url==='/api/membership/rewards'&&code)throw Object.assign(new Error('Session expired'),{code});return url==='/api/leaderboard'?{entries:[{rank:1}]}:{pointsSaved:true}},
  close:()=>calls.push('close'),onJoin:(...args)=>joins.push(args),paint:board=>painted.push(board),
 };
 vm.runInNewContext(stripTypeScriptTypes(flow),context);
 return {context,save,status,retry,calls,joins,painted,run};
}
for(const code of ['invalid_token','rewards_verification_required']){
 test(`${code}: rankings stay open; sign-in requires an explicit save click`,async()=>{
  const f=fixture(code);await f.context.refresh();
  assert.equal(f.painted.length,1);assert.ok(f.calls.includes('/api/leaderboard'));
  assert.ok(!f.calls.includes('close'));assert.equal(f.joins.length,0);
  assert.equal(f.save.hidden,false);assert.match(f.save.textContent,/SIGN IN/);assert.match(f.status.textContent,/score is recorded/);
  assert.equal(f.run.rewardSaved,undefined);assert.equal(f.retry.hidden,true);
  f.save.onclick();assert.equal(f.joins.length,1);assert.equal(f.joins[0][0],true);assert.equal(f.joins[0][1].gameId,'verified-run');assert.equal(f.joins[0][1].points,12500);
 });
}
test('a valid session saves coins and subsequent refresh does not repeat credit requests',async()=>{
 const f=fixture();await f.context.refresh();await f.context.refresh();
 assert.equal(f.run.rewardSaved,true);assert.equal(f.calls.filter(x=>x==='/api/membership/rewards').length,1);assert.equal(f.calls.filter(x=>x==='/api/leaderboard').length,2);assert.equal(f.painted.length,2);assert.equal(f.joins.length,0);
});
test('other reward failures retain rankings and offer retry without a forced verification redirect',async()=>{
 const f=fixture('provider_unavailable');await f.context.refresh();assert.equal(f.painted.length,1);assert.equal(f.retry.hidden,false);assert.equal(f.joins.length,0);f.save.onclick();assert.equal(f.joins[0][0],false);
});
for(const state of ['guest','no-completed-game']){
 test(`${state}: opening rankings does not request rewards or sign-in`,async()=>{
  const f=fixture(undefined,{player:state==='guest'?{member:false}:{member:true}});if(state==='no-completed-game')f.run.ended=false;
  await f.context.refresh();assert.equal(f.painted.length,1);assert.ok(!f.calls.includes('/api/membership/rewards'));assert.equal(f.joins.length,0);
 });
}
test('public rankings render while the completed replay verification is still pending',async()=>{
 let release,startedResolve;const started=new Promise(resolve=>{startedResolve=resolve});const pending=new Promise(resolve=>{release=resolve});
 const f=fixture(undefined,{submit:async()=>{startedResolve();await pending;f.run.submitted=true;f.run.score=12500;f.run.rewardSaved=true}});f.run.submitted=false;
 const refresh=f.context.refresh();await started;
 assert.equal(f.painted.length,1);assert.equal(f.run.submitted,false);assert.match(f.status.textContent,/awaiting verification/);
 assert.ok(f.calls.includes('/api/leaderboard'));
 release();await refresh;
 assert.equal(f.painted.length,2);
});
