import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';

const member='a'.repeat(64),guest='b'.repeat(64),other='c'.repeat(64);
async function withServer(mode,check,setup=()=>{}){
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const directory=await mkdtemp(join(tmpdir(),'sofacet-board-'));
 const store={players:{[member]:{name:'asha kapoor',profile:{customerId:'fixture-member'},best:41000,bestVerified:true,bestAt:1},[guest]:{name:'Player BBBB',best:41000,bestVerified:true,bestAt:2},[other]:{name:'noor syed',profile:{customerId:'fixture-other'},best:49500,bestVerified:true,bestAt:3}},games:{}};
 setup(store);
 await writeFile(join(directory,'players.json'),JSON.stringify(store));
 const origin='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,DATA_DIR:directory,PORT:String(port),HOST:'127.0.0.1',APP_ORIGIN:origin,LEADERBOARD_MODE:mode,REWARDS_API_KEY:'',REWARDS_ADMIN_SECRET:''},stdio:['ignore','pipe','pipe']});
 const exited=once(child,'exit');
 try{
  await Promise.race([once(child.stdout,'data'),exited.then(()=>{throw Error('Fixture server stopped')}),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Fixture server timeout')),10000);timer.unref()})]);
  await check(async(path,id)=>fetch(origin+path,{headers:id?{Cookie:'sofacet_pinball_player='+id}:{}}));
 }finally{child.kill('SIGTERM');await exited;await rm(directory,{recursive:true,force:true})}
}
test('every visitor sees public names and real ranks; equal scores use first server timestamp',async()=>{
 await withServer('game',async request=>{
  for(const id of [undefined,guest,member]){
   const response=await request('/api/leaderboard',id),board=await response.json();assert.equal(response.status,200);
   assert.deepEqual(board.entries.map(row=>[row.rank,row.display_name,row.points]),[[1,'Noor S.',49500],[2,'Asha K.',41000],[3,id===guest?'You':'Player B.',41000]]);
   if(id===guest){assert.equal(board.saved,false);assert.equal(board.me.rank,3);assert.equal(board.me.display_name,'You')}
   if(id===member){assert.equal(board.saved,true);assert.equal(board.me.display_name,'Asha K.')}
  }
 });
});
test('public external rewards mode reaches its service instead of rejecting guests',async()=>{
 await withServer('rewards',async request=>{const response=await request('/api/leaderboard',guest);assert.equal(response.status,503);assert.notEqual((await response.json()).message,'Please register to view the leaderboard.')});
});

test('support adjustments rank by account, including a member without a linked browser', async () => {
 const newBrowser='d'.repeat(64);
 await withServer('game',async request=>{
  const board=await (await request('/api/leaderboard',newBrowser)).json();
  assert.deepEqual(board.entries.map(row=>[row.rank,row.display_name,row.points,row.score_source]),[
   [1,'Asha K.',199000,'support_adjustment'],[2,'Sam R.',191100,'support_adjustment'],
   [3,'Noor S.',49500,undefined],[4,'Player B.',41000,undefined],
  ]);
  assert.equal(board.me.rank,1);
  assert.equal(board.me.is_you,true);
  const player=await (await request('/api/player',newBrowser)).json();
  assert.equal(player.best_score,199000);
  const publicBoard=await (await request('/api/leaderboard',guest)).json();
  assert.equal(publicBoard.me.rank,4);
  assert.ok(!JSON.stringify(publicBoard).includes('fixture-offline'));
 },store=>{
  store.players[newBrowser]={name:'Asha K.',profile:{customerId:'fixture-member'}};
  store.rewardAccounts={
   'fixture-member':{leaderboardAdjustment:{score:199000,displayName:'Asha K.',playedAt:1,caseId:'case-1'}},
   'fixture-offline':{leaderboardAdjustment:{score:191100,displayName:'Sam R.',playedAt:2,caseId:'case-2'}},
  };
 });
});
