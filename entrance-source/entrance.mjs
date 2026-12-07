import {presentationReady, modelDownload, videoEntrance, setStartupStatus, finishStartupStatus, completePreparation, cancelStartup} from './startup.mjs';
import { createLandingCopy } from '/assets/kinetic-copy.js?v=welcome-scroll-3';
import { createAssemblyClock } from './assembly-clock.mjs';
import { storyFrameAt } from './story-timing.mjs';
import { createJourneyScrollMap, JOURNEY_START_FRAME } from './journey-scroll.mjs';
import { advanceJourneyFrame, createJourneyCompletion, FINAL_FRAME_HOLD_MS } from './journey-motion.mjs';
import { createFrameRatePanel } from './frame-rate-panel.js';
import { framePlacement } from '/frame-placement.js';
import { siteSound, CHESS_HIT_FRAME } from '/sounds/site-audio.js?v=frames-f48ace593c02';
import { captureError } from '../shared/analytics.js';
import { loadDoorwayAssets } from './doorway-assets.mjs';

const $=id=>document.getElementById(id);
const firstFrame=JOURNEY_START_FRAME,lastFrame=CHESS_HIT_FRAME;
const completion=createJourneyCompletion(lastFrame);
const journeyScroll=createJourneyScrollMap(firstFrame,lastFrame),travel=journeyScroll.travel;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const coarse=matchMedia('(any-pointer: coarse)');
const hoverInput=matchMedia('(any-hover: hover) and (any-pointer: fine)');
const parameters=new URLSearchParams(location.search);
const performanceMode=!videoEntrance&&parameters.get('quality')!=='reference';
const showFPS=parameters.has('debug')||parameters.has('debug/1')||parameters.has('perf');
const game=$('game-page'),main=$('entrance'),stage=$('scene-frame'),viewport=$('scene-viewport');
const assembly=createAssemblyClock({reducedMotion:reduced.matches});
let journey,updateCopy,framing,ready=false,gameLoaded=false,gameRequested=false,gameVisible=false;
let phase='loading',gameLoader,gameReadyObserver;
let gameRecovering=false;
let startupFailed=false,worldPrepared=false,journeyUnlocked=false;
let frame=firstFrame,presentedFrame=firstFrame,target=firstFrame,raf=0,lastTime=0,placement,renderView;
let finalFramePresentedAt=Infinity;
const doorwayDownload=new AbortController();
let pointer=null,doorwayStage,doorwayRenderer,doorwayLoading=false,doorwayFailed=false,doorwayActive=false,doorwayElapsed=0;
let touchAim=null,touchGesture=null,touchPulseTimer=null;
const touchTapSlop=12,touchTapMaxMs=280,touchPulseMs=440;
const doorwayFadeMs=320,doorwayLiftMs=680;
const doorwayPreparationLimitMs=8000;
const doorwaySettleMs=560,doorwayExitFadeMs=180,doorwayDepartureMs=260;
let doorwayExit=null,doorwayDepartureElapsed=doorwayDepartureMs;
// The viewport is fixed throughout scrolling. Measure on resize rather than
// forcing layout after each video's crop/copy style update.
let viewportSize=viewport.getBoundingClientRect();
document.documentElement.style.setProperty('--travel',travel+'px');
if(videoEntrance)document.body.setAttribute('data-journey-locked','');
history.scrollRestoration='manual';
const frameRate=showFPS?createFrameRatePanel({label:videoEntrance?'Rendered video':'Live 3D model',travel,firstFrame,
  compareURL:'/video?perf=1',compareLabel:'Video debug ↗',
  getState:()=>{const renderer=journey?.renderer,canvas=renderer?.domElement;return {
    ready,game:gameRequested,frame:phase==='assembly'?assembly.frame:frame,
    seeking:phase==='assembly'||Math.abs(target-frame)>.15,
    details:canvas?(videoEntrance?`${journey.sourceWidth} × ${journey.sourceHeight} · video source\n${canvas.width} × ${canvas.height} · visible pixels`:`${canvas.width} × ${canvas.height} · ${renderer.getPixelRatio().toFixed(2)}× pixels\n${renderer.info.render.calls} draw calls`):''
  };}
}):null;

async function loadMainPresentation(){
  // All markup and styles come from index.html at build time. Imports reuse the
  // same controllers as /video, without fetching and parsing that page again.
  await Promise.all([
    import(new URL($('game-loader-controller').getAttribute('src'),document.baseURI).href),
    import(new URL($('entrance-navigation-controller').getAttribute('src'),document.baseURI).href),
  ]);
  gameLoader=window.sofacetGameLoader;
  $('game-loading-screen').addEventListener('sofacet:game-loader-ready',showGame);
  $('skip-game').addEventListener('click',event=>{event.preventDefault();enterGame();});
}
function placementAt(at,rect){
  const index=Math.floor(at),next=Math.min(index+1,framing.points.length-1);
  const focus=framing.points[index].map((v,i)=>v+(framing.points[next][i]-v)*(at-index));
  return framePlacement(rect.width,rect.height,focus,true);
}
function videoViewAt(at){
  const rect=viewportSize,current=placementAt(at,rect);
  return {fullWidth:current.width,fullHeight:current.height,x:-current.x,y:-current.y,width:rect.width,height:rect.height};
}
function placeStage(){
  if(!framing)return;
  const rect=viewportSize;
  // A decoded video frame and its responsive crop must move together. The
  // requested scroll frame can be several frames ahead while a seek completes.
  placement=placementAt(videoEntrance?presentedFrame:frame,rect);
  renderView={fullWidth:placement.width,fullHeight:placement.height,x:-placement.x,y:-placement.y,width:rect.width,height:rect.height};
  const visibleArea=videoEntrance||performanceMode;
  const width=(visibleArea?rect.width:placement.width)+'px',height=(visibleArea?rect.height:placement.height)+'px';
  if(stage.style.width!==width)stage.style.width=width;
  if(stage.style.height!==height)stage.style.height=height;
  const transform=visibleArea?'none':`translate3d(${placement.x}px,${placement.y}px,0)`;
  if(stage.style.transform!==transform)stage.style.transform=transform;
  placeDoorway();
}
function placeDoorway(){
  if(!doorwayStage)return;
  const {width,height,x,y}=placementAt(firstFrame,viewportSize);
  const transform=`translate3d(${x}px, ${y}px, 0px)`;
  const cssWidth=width+'px',cssHeight=height+'px';
  const resized=doorwayStage.style.width!==cssWidth||doorwayStage.style.height!==cssHeight;
  if(resized){
    Object.assign(doorwayStage.style,{width:cssWidth,height:cssHeight});
    doorwayRenderer?.resize();
  }
  if(doorwayStage.style.transform!==transform)doorwayStage.style.transform=transform;
}
async function prepareDoorway(pointsReady,onHalfReady){
  if(doorwayLoading||doorwayRenderer||doorwayFailed||doorwayDownload.signal.aborted)return;
  doorwayLoading=true;
  // A module import, image decode or renderer setup can stay pending after abort.
  // Release the logo gate directly and let the buffered video own the first frame.
  const deadline=setTimeout(()=>{
    doorwayFailed=true;disposeDoorway();requestTick();
  },doorwayPreparationLimitMs);
  const release=()=>{clearTimeout(deadline);onHalfReady();};
  doorwayDownload.signal.addEventListener('abort',release,{once:true});
  try{
    // WebKit can withhold animation frames until the document finishes loading.
    // A hung optional import must never become one of its load dependencies.
    if(document.readyState!=='complete'){
      await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));
      if(doorwayDownload.signal.aborted)return;
    }
    const sizes=document.body.dataset.doorwaySizes.split(',').map(Number);
    const [assets]=await Promise.all([
      loadDoorwayAssets({sizes,signal:doorwayDownload.signal,onHalfReady}),
      pointsReady,
    ]);
    if(doorwayDownload.signal.aborted)return;
    doorwayStage=document.createElement('div');doorwayStage.id='doorway-scene';
    doorwayStage.setAttribute('aria-hidden','true');doorwayStage.style.visibility='hidden';
    stage.after(doorwayStage);placeDoorway();
    const {createRenderer,...resources}=assets;
    const overlay=await createRenderer({stage:doorwayStage,signal:doorwayDownload.signal,...resources});
    if(doorwayDownload.signal.aborted){overlay.dispose();return;}
    doorwayRenderer=overlay;
    overlay.renderer.domElement.addEventListener('webglcontextlost',()=>{
      if(doorwayFailed||doorwayDownload.signal.aborted)return;
      doorwayFailed=true;disposeDoorway();requestTick();
    });
    requestTick();
  }catch(error){
    if(!doorwayDownload.signal.aborted){
      doorwayFailed=true;disposeDoorway();console.warn('Doorway interaction unavailable.',error);
    }
  }finally{
    doorwayDownload.signal.removeEventListener('abort',release);
    doorwayLoading=false;release();requestTick();
  }
}
function disposeDoorway(){
  cancelDoorwayTouch();
  doorwayDownload.abort();doorwayRenderer?.dispose();doorwayRenderer=null;doorwayStage?.remove();doorwayStage=null;
}
function doorwayEase(progress){
  const t=Math.max(0,Math.min(1,progress));
  return t*t*(3-2*t);
}
function renderDoorway(now,dt){
  const renderer=videoEntrance?(doorwayLoading?null:doorwayRenderer):journey;
  const canAnimate=phase==='idle'&&frame===firstFrame&&target===firstFrame&&!reduced.matches;
  const backgroundReady=!videoEntrance||doorwayActive||(presentedFrame===firstFrame&&journey.settled);
  if(!canAnimate||!backgroundReady||!renderer){
    if(doorwayActive)renderer?.resetDoorway();
    if(doorwayStage)doorwayStage.style.visibility='hidden';
    doorwayActive=false;doorwayElapsed=0;
    return false;
  }
  // Blend the two assembled poses first, then ease in the lift from rest.
  if(doorwayActive)doorwayElapsed=Math.min(doorwayElapsed+dt,doorwayFadeMs+doorwayLiftMs);
  const opacity=doorwayEase(doorwayElapsed/doorwayFadeMs);
  const lift=doorwayEase((doorwayElapsed-doorwayFadeMs)/doorwayLiftMs);
  const active=!!renderer.renderDoorway(touchAim??pointer,dt,now,lift);
  if(doorwayStage){
    doorwayStage.style.opacity=opacity;
    doorwayStage.style.visibility=active?'visible':'hidden';
  }
  doorwayActive=active;
  return active;
}
function settleDoorwayBeforeScroll(dt){
  if(!videoEntrance||!doorwayActive||!doorwayRenderer||frame!==firstFrame||reduced.matches){
    doorwayExit=null;
    return false;
  }
  const leaving=target>firstFrame;
  const duration=doorwaySettleMs+doorwayExitFadeMs;
  if(!doorwayExit){
    if(!leaving)return false;
    doorwayExit={elapsed:0,draw:doorwayRenderer.captureSettle(),opacity:Number(doorwayStage.style.opacity)};
  }else{
    // Reversing to the doorway retraces the same pose and fade.
    doorwayExit.elapsed=Math.max(0,Math.min(duration,doorwayExit.elapsed+(leaving?dt:-dt)));
  }
  const {elapsed,draw,opacity}=doorwayExit;
  draw(doorwayEase(elapsed/doorwaySettleMs));
  doorwayStage.style.opacity=opacity*(1-doorwayEase((elapsed-doorwaySettleMs)/doorwayExitFadeMs));
  if(elapsed===duration){
    doorwayStage.style.visibility='hidden';
    doorwayRenderer.resetDoorway();
    doorwayActive=false;doorwayElapsed=0;doorwayExit=null;doorwayDepartureElapsed=0;
  }else if(!leaving&&elapsed===0){
    doorwayExit=null;
  }
  return true;
}
function unlockJourney(){
  if(journeyUnlocked)return;
  journeyUnlocked=true;
  document.body.removeAttribute('data-journey-locked');
  $('journey-preparation').hidden=true;
  finishStartupStatus();
  $('scene-loading-status').setAttribute('data-ready','');
  setTimeout(()=>{$('scene-loading-status').hidden=true},1500);
  window.scrollTo(0,history.state?.sofacetWorldScroll || 0);
  syncScroll();requestTick();
}
function startScene(){
  if(gameRequested||startupFailed)return;
  phase=videoEntrance||assembly.active?'assembly':'idle';document.body.dataset.phase=phase;ready=true;
  if(history.state?.sofacetGame){enterGame();return;}
  if(videoEntrance&&!reduced.matches)void prepareDoorway(null,()=>{});
  if(!videoEntrance)unlockJourney();
  siteSound.setActive(true);requestTick();
}
async function prepareScene(){
  if(gameRequested||startupFailed)return;
  // Replace the old video poster while the loader is still opaque. The fade
  // must reveal the relocated 3D opening, with its animation held until ready.
  frame=firstFrame;updateCopy(assembly.active?assembly.frame:240);placeStage();journey.resize();
  if(videoEntrance||assembly.active)journey.renderAssemblyAt(assembly.frame);else journey.renderAt(frame);
  await journey.whenSettled?.();
  $('scene-poster').remove();
}
function gameVisibility(visible){
  game.contentWindow?.postMessage({type:'sofacet:experience-visibility',visible},location.origin);
}
// This parent owns the reward story; the hidden game must not wait on a second story.
function loadGame(){if(!game.getAttribute('src'))game.src='/game?loader=parent';}
function recoverGame(){
  if(gameRecovering||gameVisible)return;
  gameRecovering=true;gameReadyObserver?.disconnect();
  // A fresh document releases both scenes and a partially initialized game.
  // The standalone loader has no route back here, so recovery cannot loop.
  location.replace('/game?recovery=entrance');
}
function showGame(){
  if(!gameLoaded||!gameRequested||gameVisible)return;
  gameVisible=true;
  document.body.dataset.game='visible';
  // Route metadata follows the active screen.
  main.inert=true;main.setAttribute('aria-hidden','true');game.inert=false;game.removeAttribute('aria-hidden');
  siteSound.handoff();siteSound.save();journey?.suspend();
  gameVisibility(!document.hidden);game.focus();
}
function enterGame({fromChess=false}={}){
  if(gameRequested)return;
  if(!history.state?.sofacetGame){
    const scroll=Math.min(scrollY,journeyScroll.scrollAtFrame(lastFrame-1));
    history.replaceState({...history.state,sofacetWorldScroll:scroll},'');
    history.pushState({...history.state,sofacetGame:true},'','/game');
  }
  gameRequested=true;cancelStartup();disposeDoorway();
  cancelAnimationFrame(raf);raf=0;journey?.suspend();siteSound.cards();
  assembly.finish();
  // Keep game work after the 3D loop stops. The origin/main loader covers real
  // game readiness, using the approved React cards.
  main.inert=true;document.body.setAttribute('data-game-loading','');
  gameLoader.show({story:fromChess});
  // The opaque React card loader now covers the chess frame. Free its geometry,
  // reflection targets and WebGL context before allocating the pinball table.
  journey?.dispose();journey=null;
  loadGame();
  // A cold mobile download can legitimately exceed 45 seconds. The shared
  // loader already explains the wait; only an actual child failure is fatal.
  if(gameLoaded)gameLoader.ready();
}
game.addEventListener('load',()=>{
  if(!game.getAttribute('src'))return;
  gameVisibility(false);gameReadyObserver?.disconnect();
  const gameStage=game.contentDocument?.getElementById('stage');
  if(!gameStage){recoverGame();return;}
  const check=()=>{
    if(gameStage.dataset.ready==='true'){
      gameLoaded=true;gameReadyObserver?.disconnect();gameLoader.ready();
    }else if(gameStage.getAttribute('aria-busy')==='false'){
      recoverGame();
    }
  };
  gameReadyObserver=new MutationObserver(check);
  gameReadyObserver.observe(gameStage,{attributes:true,attributeFilter:['data-ready','aria-busy']});check();
});
$('scroll-hint').addEventListener('click',()=>{siteSound.unlock();window.scrollTo({top:window.scrollY+innerHeight*.8,behavior:reduced.matches?'instant':'smooth'});});
const touchPoint=event=>({x:event.clientX,y:event.clientY});
function isTouchingBall(point){
  return ready&&doorwayActive&&!doorwayExit&&target===firstFrame&&!reduced.matches
    &&doorwayRenderer?.containsPointer(point);
}
function clearTouchAim(){
  clearTimeout(touchPulseTimer);touchPulseTimer=null;touchAim=null;
}
function cancelDoorwayTouch(){
  const id=touchGesture?.id;
  touchGesture=null;clearTouchAim();
  if(id!==undefined&&viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
}
viewport.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='touch'||!event.isPrimary||touchGesture)return;
  const point=touchPoint(event);
  if(!isTouchingBall(point))return;
  clearTouchAim();pointer=null;
  const drag=!journeyUnlocked;
  touchGesture={id:event.pointerId,start:point,at:event.timeStamp,moved:false,drag};
  if(drag){
    viewport.setPointerCapture(event.pointerId);
    touchAim=point;requestTick();
  }
},{passive:true});
viewport.addEventListener('pointermove',event=>{
  if(event.pointerType==='touch'){
    if(touchGesture?.id!==event.pointerId)return;
    const point=touchPoint(event),{start}=touchGesture;
    touchGesture.moved ||= Math.hypot(point.x-start.x,point.y-start.y)>touchTapSlop;
    if(touchGesture.drag){touchAim=point;requestTick();}
    return;
  }
  if(touchGesture||!hoverInput.matches||reduced.matches)return;
  if(touchAim)clearTouchAim();
  pointer={x:event.clientX,y:event.clientY};
  if(ready&&target===firstFrame&&!gameRequested)requestTick();
},{passive:true});
function finishDoorwayTouch(event){
  const gesture=touchGesture;
  if(gesture?.id!==event.pointerId)return;
  const point=touchPoint(event);
  const tapped=event.type==='pointerup'&&!gesture.moved&&event.timeStamp-gesture.at<=touchTapMaxMs
    &&Math.hypot(point.x-gesture.start.x,point.y-gesture.start.y)<=touchTapSlop&&isTouchingBall(point);
  cancelDoorwayTouch();
  if(tapped){
    touchAim=point;
    touchPulseTimer=setTimeout(()=>{clearTouchAim();requestTick();},touchPulseMs);
  }
  requestTick();
}
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  viewport.addEventListener(type,finishDoorwayTouch,{passive:true});
}
function releasePointer(){if(pointer){pointer=null;if(doorwayActive)requestTick();}}
viewport.addEventListener('pointerleave',releasePointer);
window.addEventListener('blur',()=>{releasePointer();cancelDoorwayTouch();requestTick();});
hoverInput.addEventListener('change',releasePointer);
reduced.addEventListener('change',()=>{
  releasePointer();cancelDoorwayTouch();
  if(videoEntrance&&ready&&!reduced.matches)void prepareDoorway(null,()=>{});
  syncScroll();requestTick();
});

function tick(now){
  raf=0;if(gameRequested||document.hidden)return;
  if(!ready)return;
  if(phase==='assembly'){
    const pose=assembly.advance(now);updateCopy(pose);journey.renderAssemblyAt(pose);
    if(assembly.active||journey.settled===false)requestTick();
    else{phase='idle';document.body.dataset.phase=phase;syncScroll();requestTick();}
    return;
  }
  const tickStart=performance.now();
  const dt=lastTime?Math.min(100,now-lastTime):16.67;lastTime=now;
  if(videoEntrance&&!journeyUnlocked){
    const animatingDoorway=renderDoorway(now,dt);
    const doorwayPresented=reduced.matches||doorwayFailed||doorwayElapsed>=doorwayFadeMs;
    if(worldPrepared&&doorwayPresented){
      journey.renderAt(firstFrame);
      if(journey.displayedFrame===firstFrame&&journey.settled&&!touchGesture?.drag)unlockJourney();
    }
    if(animatingDoorway)requestTick();else lastTime=0;
    return;
  }
  if(settleDoorwayBeforeScroll(dt)){requestTick();return;}
  // Ease into the queued scroll, including a long swipe made while the ball closes.
  doorwayDepartureElapsed=target===firstFrame?doorwayDepartureMs:Math.min(doorwayDepartureMs,doorwayDepartureElapsed+dt);
  const travelTarget=firstFrame+(target-firstFrame)*doorwayEase(doorwayDepartureElapsed/doorwayDepartureMs);
  // Scroll chooses the destination while decoding catches up asynchronously.
  // Only the final handoff below waits for a settled, visible picture.
  frame=advanceJourneyFrame(frame,reduced.matches?target:travelTarget,dt,{coarse:coarse.matches,reducedMotion:reduced.matches});
  if(videoEntrance)frame=completion.advance(frame,{target,presented:presentedFrame,now,reducedMotion:reduced.matches});
  if(!videoEntrance){placeStage();presentJourneyFrame(frame);}
  const pageTime=performance.now()-tickStart;
  const animatingDoorway=renderDoorway(now,dt);
  if(videoEntrance||!animatingDoorway)journey.renderAt(frame);
  if(journey.profileFrames.length)journey.profileFrames.at(-1).page=pageTime;
  if(frame===lastFrame&&target===lastFrame){
    // A completed scroll/seek is not enough: leave the decoded final picture
    // on screen for a presentation interval before the opaque cards replace it.
    if(videoEntrance){
      if(!journey.settled||presentedFrame!==lastFrame){requestTick();return;}
      // A decode callback can run before a long task. Start the hold on the
      // next eligible RAF and leave this rendering opportunity intact, instead
      // of expiring the hold before the final canvas could ever be painted.
      if(finalFramePresentedAt===Infinity)finalFramePresentedAt=now;
      if(now-finalFramePresentedAt<FINAL_FRAME_HOLD_MS){requestTick();return;}
    }
    enterGame({fromChess:true});return;
  }
  if(frame!==target||animatingDoorway)requestTick();else lastTime=0;
}
function presentJourneyFrame(at){
  const scrolledFrame=videoEntrance?at:target;
  updateCopy.setScrolled(journeyScroll.scrollAtFrame(scrolledFrame));updateCopy(storyFrameAt(at));
  document.body.toggleAttribute('data-scrolled',scrolledFrame>firstFrame+8);
  $('progress').style.transform=`scaleX(${(at-firstFrame)/(lastFrame-firstFrame)})`;
  siteSound.frame(at);
}
function requestTick(){if(!raf&&!document.hidden&&!gameRequested)raf=requestAnimationFrame(tick);}
function syncScroll(){
  if(!ready||!journeyUnlocked)return;
  // A swipe can enter the journey immediately, without waiting for assembly.
  if(phase==='assembly'&&scrollY>0){assembly.finish();frame=firstFrame;phase='idle';document.body.dataset.phase=phase;}
  target=journeyScroll.frameAtScroll(scrollY);
  requestTick();
}
window.addEventListener('scroll',syncScroll,{passive:true});
window.addEventListener('popstate',event=>{
  if(gameRequested&&!event.state?.sofacetGame)location.reload();
  else if(ready&&event.state?.sofacetGame)enterGame();
});
const resizeObserver=new ResizeObserver(()=>{
  viewportSize=viewport.getBoundingClientRect();
  placeStage();if(journey){journey.resize();requestTick();}
});
resizeObserver.observe(viewport);
document.addEventListener('visibilitychange',()=>{
  gameVisibility(gameVisible&&!document.hidden);
  if(document.hidden){releasePointer();cancelDoorwayTouch();completion.suspend(performance.now());cancelAnimationFrame(raf);raf=0;lastTime=0;assembly.suspend();journey?.suspend();}
  else if(!gameRequested){finalFramePresentedAt+=completion.resume(performance.now());journey?.suspend(false);requestTick();}
});
window.addEventListener('pagehide',event=>{
  if(ready&&!gameRequested)history.replaceState({...history.state,sofacetWorldScroll:scrollY},'');
  completion.suspend(performance.now());assembly.suspend();
  if(!event.persisted){disposeDoorway();cancelAnimationFrame(raf);gameReadyObserver?.disconnect();resizeObserver.disconnect();updateCopy?.destroy();journey?.dispose();frameRate?.destroy();}
});
window.addEventListener('pageshow',event=>{if(event.persisted){gameVisibility(gameVisible);if(!gameRequested){finalFramePresentedAt+=completion.resume(performance.now());journey?.suspend(false);requestTick();}}});
// Read-only state for verifying scroll and handoff in the test entrance.
window.entrancePreview={get ready(){return ready&&journeyUnlocked;},get phase(){return phase;},get frame(){return frame;},get displayedFrame(){return journey?.displayedFrame??frame;},get settled(){return journey?.settled??true;},get gameVisible(){return gameVisible;},get gameLoaded(){return gameLoaded;},get renderer(){return journey?.renderer;},get profile(){return journey?.profileFrames;},get quality(){return journey?.policy;},get resolution(){return journey?.resolution;},get batching(){return journey?.batchingMode;}};

try{
  const pointsReady=fetch('/assets/ball-framing.json').then(r=>{if(!r.ok)throw Error('Camera framing unavailable');return r.json();}).then(points=>{framing=points;placeStage();});
  const doorwayHalfReady=videoEntrance&&!reduced.matches
    ?new Promise(resolve=>{void prepareDoorway(pointsReady,resolve);})
    :Promise.resolve();
  const copyReady=(async()=>{
    await loadMainPresentation();
    const [copy]=await Promise.all([createLandingCopy(),pointsReady]);
    updateCopy=copy;
  })();
  const scenePrepared=(async()=>{
    const renderModule=await (videoEntrance?import('./video-renderer.mjs'):import('./journey-renderer.mjs'));
    await pointsReady;
    if(gameRequested||startupFailed)return;
    journey=await renderModule.createJourneyRenderer({stage,
      profile:parameters.has('profile'),diagnostics:showFPS,performanceMode,enableDoorway:!videoEntrance,renderView:at=>videoEntrance?videoViewAt(at):renderView,
      pixelRatio:()=>Math.min(devicePixelRatio||1,1.5,1920/placement.width,1080/placement.height),
      onProgress:(loaded,total)=>setStartupStatus('Preparing your journey…',Math.floor(loaded/total*100)),
      onStatus:message=>{if(message)setStartupStatus(message);},
      onRender:({frame:drawnFrame})=>{
        if(videoEntrance){
          presentedFrame=drawnFrame;finalFramePresentedAt=Infinity;placeStage();
          if(ready&&phase!=='assembly'){
            presentJourneyFrame(drawnFrame);
            if(!journeyUnlocked||drawnFrame===firstFrame&&target===firstFrame&&doorwayRenderer&&!reduced.matches)requestTick();
          }
        }
        frameRate?.record();
      },
      onError:error=>{captureError(error,{source:'entrance_renderer'});console.error(error);if(ready&&!gameRequested)enterGame();},
    });
    if(gameRequested||startupFailed){journey.dispose();journey=null;return;}
    if(videoEntrance)await journey.loadOpening();
    else await journey.loadVariant('compact',{download:modelDownload});
    if(gameRequested||startupFailed){journey?.dispose();journey=null;return;}
  })();
  await Promise.all([copyReady,scenePrepared,doorwayHalfReady]);
  if(!gameRequested&&!startupFailed){
    await prepareScene();
    // The opening has its own buffer. Use the remaining intro time for the journey.
    const worldLoading=videoEntrance?journey.loadVariant():null;
    worldLoading?.catch(()=>{});
    completePreparation();
    await presentationReady;
    startScene();
    if(worldLoading){await worldLoading;worldPrepared=true;requestTick();}
  }
}catch(error){
  if(error?.name!=='AbortError')captureError(error,{source:'entrance_startup'});
  startupFailed=true;cancelStartup();
  journey?.dispose();journey=null;
  if(!gameRequested){
    document.body.dataset.error='';console.error(error);
    await presentationReady;
    // The entrance is optional. Recover through the normal game loader instead
    // of stopping visitors on a separate error screen that needs another tap.
    if(!gameRequested){
      if(gameLoader)enterGame();
      else location.replace('/game');
    }
  }
}
