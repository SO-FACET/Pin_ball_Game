import {createServer} from 'node:http';
import {randomBytes,randomUUID,timingSafeEqual,createHash} from 'node:crypto';
import {createReadStream,mkdirSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {normalisePhone} from './membership-source/src/phone.js';
import {ServiceError,rewardsLeaderboard,awardPoints} from './rewards.mjs';
import {validateInputs,verifyGame} from './verify-game.mjs';
import {cleanTouchGrid} from './shared/touch-grid.js';
import {checkBrowser,checkChallenge,checkRecentGames,rejectPlay} from './fair-play.mjs';
import {createVerificationJobs} from './verification-jobs.mjs';
import {REPLAY_VERSION} from './game-source/src/simulation.ts';
import {createMembershipApi} from './membership-api.mjs';
import {startRewardRecovery} from './reward-recovery.mjs';
import {leaderboardName} from './game-source/src/player-copy.ts';
import {gameLeaderboard,playerBest} from './game-leaderboard.mjs';
import {routeDocuments,canonicalHref} from './site-routes.js';
import {renderSEO,sitemap,robots} from './seo.mjs';
import {searchHTTP} from './search-http.mjs';
import {startPublisher} from './indexnow-publisher.mjs';
import {normaliseArtworkCDNBase} from './shared/artwork-assets.js';
import {analyticsConfig,analyticsUserId} from './analytics-config.mjs';
import {createServerTelemetry,installServerErrorHandlers} from './server-telemetry.mjs';

const root=resolve(fileURLToPath(new URL('.',import.meta.url)));
const serverTelemetry=createServerTelemetry(),serverErrors=installServerErrorHandlers(serverTelemetry);
const artworkCDN=normaliseArtworkCDNBase(process.env.ARTWORK_CDN_BASE_URL??'https://media.sofacet.com');
const dir=resolve(process.env.DATA_DIR||resolve(root,'data'));
const file=resolve(dir,'players.json');
let store;
try{mkdirSync(dir,{recursive:true});store=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{players:{},games:{}}}catch(error){
 if(!serverTelemetry.enabled)throw error;
 await serverErrors.fatal(error,'startup');
 throw error;
}
// ponytail: atomic local storage for one server process; use a shared database before running multiple replicas.
function commit(change){const previous=structuredClone(store);try{change();writeFileSync(file+'.tmp',JSON.stringify(store),{mode:0o600});renameSync(file+'.tmp',file)}catch(error){store=previous;throw error}}
function fail(status,message){throw new ServiceError(status,message)}
function json(response,status,data){response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(data))}
async function body(request,limit=8192){let data='';for await(const chunk of request){data+=chunk;if(Buffer.byteLength(data)>limit)fail(413,'The request is too large.')}try{return JSON.parse(data||'{}')}catch{fail(400,'Please send valid JSON.')}}
const publicPlayer=p=>({display_name:p.name,member:!!p.profile,best_score:playerBest(store,p)});
const playerId=request=>/(?:^|;\s*)sofacet_pinball_player=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie||'')?.[1];
function player(request,response){
 const id=playerId(request);
 if(id&&store.players[id])return [id,store.players[id]];
 const fresh=randomBytes(32).toString('hex');
 commit(()=>{store.players[fresh]={name:'Player '+fresh.slice(0,4).toUpperCase()}});
 response.setHeader('Set-Cookie',`sofacet_pinball_player=${fresh}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${process.env.APP_ORIGIN?.startsWith('https://')?'; Secure':''}`);
 return [fresh,store.players[fresh]];
}
function name(value){if(typeof value!=='string')fail(400,'Please enter your player name.');const result=value.trim().replace(/\s+/g,' ');if(!result||result.length>40||/[\x00-\x1f\x7f]/.test(result))fail(400,'Use a player name between 1 and 40 characters.');return result}
function phone(value){const normalized=normalisePhone(value);if(!normalized)fail(400,'Please enter a valid phone number, including its country code.');return normalized}
const requests=new Map();
function rateLimit(request){const now=Date.now(),key=request.socket.remoteAddress;for(const [ip,bucket] of requests)if(now>bucket.until)requests.delete(ip);const bucket=requests.get(key)||{count:0,until:now+60000};bucket.count++;requests.set(key,bucket);if(bucket.count>120)fail(429,'Too many requests. Please wait a minute and try again.')}
function sameOrigin(request){const expected=process.env.APP_ORIGIN||'http://'+request.headers.host;const shopPreview=process.env.APP_ORIGIN==='https://sofacet.com'&&request.headers.host==='shopsofacet.com'&&request.headers.origin==='https://shopsofacet.com';if(request.headers.origin!==expected&&!shopPreview)fail(403,'Please submit this request from the game.');if(!request.headers['content-type']?.startsWith('application/json'))fail(415,'Please send JSON.');}
function trusted(request){const secret=process.env.REWARDS_ADMIN_SECRET;if(!secret)fail(503,'Redeemable rewards are disabled.');const actual=Buffer.from(request.headers.authorization||''),expected=Buffer.from('Bearer '+secret);if(actual.length!==expected.length||!timingSafeEqual(actual,expected))fail(401,'Unauthorized.');}
const gameBoard=id=>gameLeaderboard(store,id);

const membershipApi=createMembershipApi({getStore:()=>store,commit,phone,publicPlayer});
startRewardRecovery(dir,membershipApi.recoverReward);
const verificationJobs=createVerificationJobs({dir,getStore:()=>store,commit,verify:verifyGame,onVerified:async gameId=>{
 const game=store.games[gameId];if(game.rewardRequestedCustomer)await membershipApi('/api/membership/rewards',{gameId},game.player);
}});
verificationJobs.resume();
function verificationResult(game,id){
 if(game.verified)return {saved:true,verified:true,score:game.score,best_score:playerBest(store,store.players[id])};
 if(game.verification?.state==='failed')throw new ServiceError(game.verification.retryable?503:400,game.verification.message);
 return {saved:false,verified:false,pending:true,message:'Your submitted game is being verified. Please keep this page open.'};
}
async function api(request,response,path){
 rateLimit(request);
 if(path==='/api/internal/rewards/award'&&request.method==='POST'){trusted(request);const data=await body(request);return json(response,200,await awardPoints(data))}
 if(request.method==='POST')sameOrigin(request);
 if(path==='/api/first-cuts'&&request.method==='POST'){
  const data=await body(request,2048);
  if(!data||typeof data!=='object'||Object.keys(data).some(key=>!['fullName','phoneNumber','email','adultPrivacyAccepted','marketingConsent'].includes(key)))fail(400,'Please submit the signup fields only.');
  const fullName=typeof data.fullName==='string'?data.fullName.trim().replace(/\s+/g,' '):'';
  if(!fullName||fullName.length>80||/[<>\x00-\x1f\x7f]/.test(fullName))fail(400,'Please enter your full name.');
  const phoneNumber=normalisePhone(data.phoneNumber);if(!phoneNumber)fail(400,'Please enter a valid mobile number.');
  const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Please enter a valid email address.');
  if(data.adultPrivacyAccepted!==true||data.marketingConsent!==true)fail(400,'Please confirm both required checkboxes.');
  const key=createHash('sha256').update(email).digest('hex');
  if(!store.firstCuts?.[key])commit(()=>{store.firstCuts??={};store.firstCuts[key]={fullName,phoneNumber,email,adultPrivacyAccepted:true,marketingConsent:true,joinedAt:Date.now()}});
  return json(response,200,{success:true});
 }
 if(path==='/api/game-load-failure'&&request.method==='POST'){
  const data=await body(request,512);
  if(!data||!['module','styles','table','collision','physics','first-frame'].includes(data.phase)||!['memory','graphics','wasm','asset','runtime'].includes(data.code)||typeof data.embedded!=='boolean'||Object.keys(data).some(key=>!['phase','code','embedded'].includes(key)))fail(400,'Invalid startup report.');
  console.warn(JSON.stringify({event:'game-load-failure',phase:data.phase,code:data.code,embedded:data.embedded}));
  return json(response,202,{received:true});
 }
 if(path==='/api/account/session'&&request.method==='GET')return json(response,200,await membershipApi(path,{},playerId(request)));
 if(path==='/api/analytics-identity'&&request.method==='GET'){
  const id=playerId(request);
  if(!analyticsConfig().enabled||!id||process.env.ANALYTICS_ID_SECRET?.length<32||!process.env.ANALYTICS_ID_SECRET)return json(response,200,{userId:null});
  try{const customer=await membershipApi(path,{},id);return json(response,200,{userId:analyticsUserId(customer.customerId)})}
  catch{return json(response,200,{userId:null})}
 }
 if(path==='/api/games/start'&&request.method==='POST'){
  const data=await body(request,4096);
  if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Please send a game start request.');
  checkBrowser(request.headers,data.webdriver);
  const {challengeSiteKey,tokenHash}=await checkChallenge(data,new URL(request.headers.origin).hostname);
  if(challengeSiteKey)return json(response,200,{challengeSiteKey});
  // Siteverify can accept two concurrent redemptions. From here through
  // commit there is no await, so only one can mint a seed on this service.
  if(tokenHash&&Object.values(store.games).some(game=>game.startTokenHash===tokenHash))rejectPlay('challenge_reused',403,'Please complete the player check again.');
  const [id,p]=player(request,response),customerId=p.profile?.customerId;
  const now=Date.now();
  checkRecentGames(store.games,id,customerId,now);
  const gameId=randomUUID(),seed=randomBytes(4).readUInt32LE();
  commit(()=>{
   for(const [key,game] of Object.entries(store.games)){
    if(now-game.startedAt>86400000&&(!game.submittedHash||game.verified)){delete store.games[key];continue}
    // A new run ends the time budget of an older run. Delayed submissions
    // can still verify all the ticks that were actually available before it.
    if(!game.verified&&!game.submittedHash&&!game.playEndedAt&&(game.player===id||(customerId&&game.startedByCustomer===customerId)))game.playEndedAt=now;
   }
   store.games[gameId]={player:id,startedAt:now,seed,version:REPLAY_VERSION,startedByCustomer:customerId,startTokenHash:tokenHash};
  });
  return json(response,201,{id:gameId,seed,version:REPLAY_VERSION});
 }
 const [id,p]=player(request,response);
 if(path==='/api/player'&&request.method==='GET')return json(response,200,publicPlayer(p));
 if(path==='/api/account'&&request.method==='GET'){
  if(!p.profile)fail(401,'Please sign in to view your account.');
  const account=await membershipApi(path,{},id);
  return json(response,200,{...account,rank:gameBoard(id).me?.rank??null});
 }
 if(path==='/api/account/signout'&&request.method==='POST'){
  await membershipApi(path,{},id);
  response.setHeader('Set-Cookie',`sofacet_pinball_player=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.APP_ORIGIN?.startsWith('https://')?'; Secure':''}`);
  return json(response,200,{success:true});
 }
 if(['/api/account/recover-outage','/api/account/details','/api/account/otp/request','/api/account/otp/verify'].includes(path)&&request.method==='POST')return json(response,200,await membershipApi(path,await body(request),id));
 // Separate sign-in and deletion still require the backend's verified account service.
 if(['/api/account/preferences','/api/account/delete'].includes(path)&&request.method==='POST'){
  if(!path.includes('/otp/')&&!p.profile)fail(401,'Please sign in to manage your account.');
  fail(503,path.includes('/otp/')?'Account sign-in by SMS is not connected yet. Please try again later.':'Account changes are not connected yet. Your details and SO/ COINS have not changed.');
 }

 if(path==='/api/membership/config'&&request.method==='GET')return json(response,200,await membershipApi(path,{},id));
 if(['/api/membership','/api/membership/otp/request','/api/membership/otp/verify','/api/membership/rewards'].includes(path)&&request.method==='POST')return json(response,200,await membershipApi(path,await body(request),id));
 if(path==='/api/member'&&request.method==='POST'){
  fail(410,'Please use the membership form and verify your phone before saving your profile.');
 }
 const match=/^\/api\/games\/([a-f0-9-]{36})\/finish$/.exec(path);
 if(match&&request.method==='GET'){
  const game=store.games[match[1]];if(!game||game.player!==id)fail(404,'This game session was not found.');
  return json(response,game.verified?200:202,verificationResult(game,id));
 }
 if(match&&request.method==='POST'){
  const data=await body(request,2*1024*1024),game=store.games[match[1]];if(!game||game.player!==id)fail(404,'This game session was not found. Please play again.');
  if(!data||typeof data!=='object'||Object.keys(data).some(key=>!['version','inputs','touchGrid'].includes(key)))fail(400,'Submit gameplay controls only. The server calculates the score.');
  if(game.version!==REPLAY_VERSION||data.version!==REPLAY_VERSION||!Number.isInteger(game.seed))fail(409,'The game version changed. Please refresh and play again.');
  if(Date.now()-game.startedAt>86400000&&!game.submittedHash)fail(410,'This game session expired. Please play again.');
  const ticks=validateInputs(data.inputs),hash=createHash('sha256').update(JSON.stringify(data.inputs)).digest('hex');
  if(game.verified){if(game.replayHash!==hash)fail(409,'This game has already been verified with different controls.');return json(response,200,{...verificationResult(game,id),replayed:true})}
  if(!game.submittedHash){
   checkBrowser(request.headers);
   if(ticks/120>((game.playEndedAt??Date.now())-game.startedAt)/1000+2)rejectPlay('elapsed_time',400,'The submitted gameplay runs faster than the elapsed game time.',match[1]);
   if(data.inputs.some(([bits])=>(bits&3)===3))rejectPlay('impossible_controls',400,'The submitted controls could not be played on this table.',match[1]);
  }
  verificationJobs.submit(match[1],data.inputs,hash,cleanTouchGrid(data.touchGrid));
  return json(response,202,{pending:true,verified:false,saved:false,message:'Your game has been submitted for verification.'});
 }
 if((path==='/api/leaderboard'||path==='/api/rewards/leaderboard')&&request.method==='GET'){
  if(path==='/api/rewards/leaderboard'||process.env.LEADERBOARD_MODE==='rewards'){
   const result=await rewardsLeaderboard();
   // Key-only lookup has no identified customer session. Do not guess a personal rewards rank.
   return json(response,200,{mode:'rewards',entries:result.entries.map(row=>({rank:row.rank,display_name:leaderboardName(row.display_name),points:row.points,is_you:false})),me:null});
  }return json(response,200,gameBoard(id));
 }
 fail(404,'This endpoint was not found.');
}
const publicFiles=new Set(['llms.txt','seo-browser.js','seo-pages.json','favicon.ico','favicon.svg','apple-touch-icon.png','icon-192.png','icon-512.png','site.webmanifest','site-routes.js','index.html','entrance-3d.html','play.html','launching-soon.html','notify.html','first-cuts-confirmation.html','about.html','privacy.html','terms.html','membership.html','faq.html','account.html','404.html','white_logo.svg','style.css','viewer.js','sequence.js','navigation.js','frame-placement.js','plate-hover.js','reference-appearance.js','sofacet-ball.js']);
const publicDirectories=new Set(['assets','vendor','sounds','leaderboard','scoreboard','references']);
const types={'.pdf':'application/pdf','.txt':'text/plain; charset=utf-8','.ico':'image/x-icon','.webmanifest':'application/manifest+json','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.json':'application/json','.glb':'model/gltf-binary','.bin':'application/octet-stream','.exr':'application/octet-stream','.hdr':'application/octet-stream','.woff2':'font/woff2','.otf':'font/otf','.ttf':'font/ttf','.mp4':'video/mp4','.m4a':'audio/mp4','.mp3':'audio/mpeg','.wav':'audio/wav'};
const server=createServer(async(request,response)=>{
 let path='';
 try{
  const requested=new URL(request.url,'http://localhost');
  // Enable the launch aliases only with the production origin. Keep Railway
  // health checks and previews on their own hostname, and never redirect POSTs.
  if(process.env.APP_ORIGIN==='https://sofacet.com'&&['GET','HEAD'].includes(request.method)&&/^(?:www\.sofacet\.com|shopsofacet\.com)(?::\d+)?$/i.test(request.headers.host||'')){
   response.writeHead(301,{Location:'https://sofacet.com'+requested.pathname+requested.search,'Cache-Control':'no-cache'});response.end();return;
  }
  path=decodeURIComponent(requested.pathname);
  // Source maps contain private source bodies and are never public assets.
  if(/\.map(?:\.(?:br|gz))?$/i.test(path))fail(404,'File not found.');
  if(path==='/health'&&(request.method==='GET'||request.method==='HEAD'))return json(response,200,{status:'ok'});
  if(path==='/api/analytics-config'&&request.method==='GET')return json(response,200,analyticsConfig());
  if(path==='/api/media-config'&&request.method==='GET')return json(response,200,{baseURL:process.env.MEDIA_CDN_BASE_URL||'',artworkBaseURL:artworkCDN,entranceManifestURL:process.env.ENTRANCE_VIDEO_MANIFEST_URL||'',entrance4kManifestURL:process.env.ENTRANCE_VIDEO_4K_MANIFEST_URL||''});
  if(await searchHTTP(request,response,requested))return;
  if(path.startsWith('/api/'))return await api(request,response,path);
  if(request.method!=='GET'&&request.method!=='HEAD')fail(405,'Method not allowed.');
  if(path==='/my-coins'||path==='/account.html'&&requested.searchParams.get('view')!=='signin'){
   let signedIn=false;
   try{signedIn=(await membershipApi('/api/account/session',{},playerId(request))).signedIn}catch(error){if(!(error instanceof ServiceError)||error.status!==401)throw error}
   if(!signedIn){requested.pathname='/sign-in';requested.searchParams.delete('view');response.writeHead(302,{Location:requested.pathname+requested.search,'Cache-Control':'no-store'});response.end();return;}
  }
  if(path==='/robots.txt'||path==='/sitemap.xml'){
   const content=path==='/robots.txt'?robots:sitemap();
   response.writeHead(200,{'Content-Type':path==='/robots.txt'?'text/plain; charset=utf-8':'application/xml; charset=utf-8','Cache-Control':'no-cache'});response.end(request.method==='HEAD'?undefined:content);return;
  }
  const canonical=canonicalHref(path+requested.search);
  if(canonical!==path+requested.search){response.writeHead(308,{Location:canonical,'Cache-Control':'no-cache'});response.end();return;}
  const relative=routeDocuments[path]||(/^\/video\/?$/.test(path)?'index.html':path.slice(1)),parts=relative.split('/');
  if(parts.some(p=>!p||p.startsWith('.')||p.includes('\\'))||!(Object.hasOwn(routeDocuments,path)||publicFiles.has(relative)||publicDirectories.has(parts[0])&&parts.length>1))fail(404,'File not found.');
  const target=resolve(root,relative);
  if(!target.startsWith(root+sep))fail(403,'Forbidden.');
  const info=await stat(target).catch(()=>null);
  if(!info?.isFile())fail(404,'File not found.');
  if(extname(target)==='.html'){
   // No configuration round trip or build-time secret is needed by the images.
   const html=Buffer.from(renderSEO(readFileSync(target,'utf8'),path).replace('</head>',artworkCDN?`<meta name="sofacet-artwork-cdn" content="${artworkCDN}"></head>`:'</head>'));
   response.writeHead(relative==='404.html'?404:200,{'Content-Type':'text/html; charset=utf-8','Content-Length':html.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
   response.end(request.method==='HEAD'?undefined:html);return;
  }
  // Range requests always address the original file. Brotli is generated by
  // the build, and only used when it is at least as fresh as the original.
  let delivery=target,deliverySize=info.size;
  const brotliEligible=extname(target)==='.glb'||/^assets\/entrance-3d\/[^/]+\.js$/.test(relative);
  const acceptsBrotli=(request.headers['accept-encoding']||'').split(',').some(item=>/^br(?:\s*;|$)/i.test(item.trim())&&!/;\s*q=0(?:\.0*)?\s*$/i.test(item));
  const compressed=brotliEligible&&!request.headers.range&&acceptsBrotli?await stat(target+'.br').catch(()=>null):null;
  if(compressed?.isFile()&&compressed.mtimeMs>=info.mtimeMs&&compressed.size<info.size){delivery=target+'.br';deliverySize=compressed.size;}
  let start=0,end=deliverySize-1,status=relative==='404.html'?404:200;
  const headers={'Content-Type':types[extname(target)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Cache-Control':publicDirectories.has(parts[0])&&extname(target)!=='.json'?'public, max-age=3600':'no-cache'};
  if(/^assets\/collective\/[a-f0-9]{20}\.(?:png|webp)$/.test(relative))headers['Cache-Control']='public, max-age=31536000, immutable';
  if(brotliEligible)headers.Vary='Accept-Encoding';
  if(delivery!==target){headers['Content-Encoding']='br';headers['X-Uncompressed-Length']=info.size;}
  if(request.headers.range){
   const match=/^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
   if(match&&(match[1]||match[2])){
    start=match[1]?Number(match[1]):Math.max(0,info.size-Number(match[2]));
    end=match[1]&&match[2]?Math.min(Number(match[2]),info.size-1):info.size-1;
   }else start=NaN;
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=info.size){response.writeHead(416,{'Content-Range':`bytes */${info.size}`});response.end();return;}
   status=206;headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;
  }
  headers['Content-Length']=Math.max(0,end-start+1);
  response.writeHead(status,headers);
  if(request.method==='HEAD'||info.size===0){response.end();return;}
  const stream=createReadStream(delivery,{start,end});
  stream.on('error',error=>{serverTelemetry.capture(error,{source:'static_stream',path,method:request.method,status:500});response.destroy()});
  response.on('close',()=>stream.destroy());
  stream.pipe(response);
 }catch(error){
  if(!(error instanceof ServiceError)||error.status>=500)serverTelemetry.capture(error,{source:'request',path,method:request.method,status:error instanceof ServiceError?error.status:500});
  if(!response.headersSent){
  const known=error instanceof ServiceError;
  if(known&&error.status===404&&!path.startsWith('/api/')&&['GET','HEAD'].includes(request.method)&&(!extname(path)||(request.headers.accept||'').includes('text/html'))){
   const document=Buffer.from(renderSEO(readFileSync(resolve(root,'404.html'),'utf8'),'/404'));
   response.writeHead(404,{'Content-Type':'text/html; charset=utf-8','Content-Length':document.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   response.end(request.method==='HEAD'?undefined:document);return;
  }
  if(known&&Number.isFinite(error.retryAfter))response.setHeader('Retry-After',String(error.retryAfter));
  json(response,known?error.status:500,{message:known?error.message:'The service could not complete this request. Please try again.',...(known&&error.code?{code:error.code}:{}),...(known&&Number.isFinite(error.retryAfter)?{retryAfter:error.retryAfter}:{})});
 }else response.end();}
});
const port=Number(process.env.PORT||8766),host=process.env.HOST||'127.0.0.1';
if(serverTelemetry.enabled)server.on('error',error=>serverErrors.fatal(error,'startup'));
server.listen(port,host,()=>console.log(`SOFACET website and pinball: http://${host}:${server.address().port}`));
const stopPublisher=startPublisher({directory:dir});
server.on('close',stopPublisher);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>serverTelemetry.shutdown().finally(()=>process.exit(process.exitCode===1?1:0))));
