import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkChallenge,checkRecentGames} from '../fair-play.mjs';
import {REPLAY_VERSION} from '../game-source/src/simulation.ts';

const keys={TURNSTILE_SITE_KEY:'public-widget',TURNSTILE_SECRET_KEY:'private-key'};
test('player check binds the provider response to its action and hostname and fails closed on outages',async()=>{
 const payload={token:'example'};
 for(const result of [{success:false},{success:true,hostname:'elsewhere.test',action:'pinball_start'},{success:true,hostname:'game.test',action:'signup'}]){
  await assert.rejects(checkChallenge(payload,'game.test',keys,async()=>Response.json(result)),{status:403});
 }
 await assert.rejects(checkChallenge(payload,'game.test',keys,async()=>{throw Error('unavailable')}),{status:503});
 await assert.rejects(checkChallenge({},'game.test',{TURNSTILE_SITE_KEY:'public'}),{status:503});
 await assert.rejects(checkChallenge({token:'x'.repeat(2049)},'game.test',keys),{status:403});
});

const playerA='a'.repeat(64),playerB='b'.repeat(64);
async function withServer(t,config={},store={players:{},games:{}}){
 const dir=await mkdtemp(join(tmpdir(),'pinball-fair-play-')),file=join(dir,'players.json');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(file,JSON.stringify(store));
 // The fixture provider deliberately accepts duplicate redemptions so the
 // service's own one-use guarantee is exercised independently of Cloudflare.
 const fixture=join(dir,'provider.mjs');
 await writeFile(fixture,`globalThis.fetch=async(url,{body})=>{
  if(url!=='https://challenges.cloudflare.com/turnstile/v0/siteverify'||body.get('secret')!=='private-key')throw Error('Unexpected provider request');
  return Response.json({success:body.get('response')==='fixture-token',hostname:'127.0.0.1',action:'pinball_start'});
 };`);
 const child=spawn(process.execPath,['--import',fixture,'server.mjs'],{
  cwd:new URL('../',import.meta.url),env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1',APP_ORIGIN:'',
  POSTHOG_SERVER_ERRORS:'false',TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET_KEY:'',...config},stdio:['ignore','pipe','pipe']
 });
 const exit=once(child,'exit');
 t.after(async()=>{if(child.exitCode===null){child.kill();await exit}});
 const [output]=await Promise.race([once(child.stdout,'data'),exit.then(()=>{throw Error('Server exited during startup')})]);
 const origin=String(output).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
 const post=(path,body,player,agent='Mozilla/5.0',extraHeaders={})=>fetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','User-Agent':agent,...extraHeaders,...(player?{Cookie:'sofacet_pinball_player='+player}:{})},body:JSON.stringify(body)});
 return {post,store:async()=>JSON.parse(await readFile(file,'utf8'))};
}

test('declared automation and incomplete player checks cannot create a ranked run',async t=>{
 const api=await withServer(t,keys);
 const start=(data,agent)=>api.post('/api/games/start',data,undefined,agent);
 for(const [data,agent] of [[{webdriver:true},'Mozilla/5.0'],[{},'HeadlessChrome/130'],[{},'agent-browser/1'],[{},'python-requests/2.32']]){
  assert.equal((await start(data,agent)).status,403);
 }
 const agent=await api.post('/api/games/start',{},undefined,'Mozilla/5.0',{'Signature-Agent':'"https://chatgpt.com"'});
 assert.equal(agent.status,403);
 const challenge=await start({});
 assert.deepEqual(await challenge.json(),{challengeSiteKey:'public-widget'});
 assert.equal((await start({token:'invalid'})).status,403);
 assert.deepEqual(await api.store(),{players:{},games:{}});
 const starts=await Promise.all([start({token:'fixture-token'}),start({token:'fixture-token'})]);
 assert.deepEqual(starts.map(r=>r.status).sort(),[201,403]);
 const game=await starts.find(r=>r.status===201).json();assert.ok(game.id);assert.equal(game.version,REPLAY_VERSION);
 const db=await api.store();assert.equal(Object.keys(db.games).length,1);
 assert.doesNotMatch(JSON.stringify(db),/fixture-token|private-key/);
});

test('new starts bound old play time across account cookies and preserve submitted games',async t=>{
 const now=Date.now(),id='11111111-1111-4111-8111-111111111111';
 const base={player:playerA,version:REPLAY_VERSION,seed:42,startedAt:now-1000,startedByCustomer:'member'};
 const players={[playerA]:{profile:{customerId:'member'}},[playerB]:{profile:{customerId:'member'}}};
 const games={[id]:{...base},queued:{...base,submittedHash:'queued'},guest:{...base,player:'other',startedByCustomer:undefined}};
 const api=await withServer(t,{}, {players,games});
 assert.equal((await api.post('/api/games/start',{},playerB)).status,201);
 const db=await api.store();assert.ok(db.games[id].playEndedAt>=now);
 assert.equal(db.games.queued.playEndedAt,undefined);assert.equal(db.games.guest.playEndedAt,undefined);
 const finish=inputs=>api.post('/api/games/'+id+'/finish',{inputs,version:REPLAY_VERSION},playerA);
 assert.equal((await finish([[0,12000]])).status,400);
 assert.equal((await finish([[3,1]])).status,400);
 const after=await api.store();assert.equal(after.games[id].submittedHash,undefined);assert.equal(after.players[playerA].bestVerified,undefined);
 assert.equal(after.rewardAccounts,undefined);
 // A delayed submission within its original time budget still reaches the replay verifier.
 assert.equal((await finish([[0,1]])).status,202);
});

test('burst protection counts distinct game receipts for the cookie or account and expires automatically',async t=>{
 const now=Date.now(),customerId='member',games={};
 for(let i=0;i<10;i++)games[i]={player:i%2?playerA:playerB,startedByCustomer:customerId,submittedAt:now-i*30_000};
 games.old={player:playerA,finishedAt:now-600_000};
 games.other={player:'other',submittedAt:now};
 assert.throws(()=>checkRecentGames(games,playerA,customerId,now),e=>e.status===429&&e.retryAfter===330);
 checkRecentGames(games,playerA,customerId,now+330_000);
 checkRecentGames(games,'other',null,now);
 const api=await withServer(t,{}, {players:{[playerA]:{profile:{customerId}}},games});
 const response=await api.post('/api/games/start',{},playerA);
 assert.equal(response.status,429);assert.ok(Number(response.headers.get('Retry-After'))>0);
 assert.equal((await response.json()).code,'game_fair_play');
 assert.equal(Object.keys((await api.store()).games).length,Object.keys(games).length);
});
