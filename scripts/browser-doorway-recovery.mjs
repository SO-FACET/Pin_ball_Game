import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const engine=process.env.SOFACET_BROWSER||'chromium';
const playwright=createRequire(import.meta.url)(process.env.SOFACET_PLAYWRIGHT_PATH||'playwright');
const browser=await playwright[engine].launch();
const url=new URL(process.env.SOFACET_ENTRANCE_URL||'http://127.0.0.1:8766/');
url.searchParams.set('entrance','2');
url.hash='experience';

try{
  for(const stall of ['module','image']){
    const page=await browser.newPage({reducedMotion:'no-preference'});
    let release,intercepted=false;
    const gate=new Promise(resolve=>{release=resolve;});
    try{
      if(stall==='module'){
        // This import accounts for more than half the optional bytes. Hold it
        // before the logo can release, then deliver it after scrolling works.
        await page.route('**/assets/entrance-3d/*.js',async route=>{
          const response=await route.fetch();
          if((await response.text()).includes('doorwayRestPoseView')){
            intercepted=true;await gate;
          }
          await route.fulfill({response});
        });
      }else{
        // Only the floor decode stalls: the logo gate can pass, but the live
        // overlay cannot render. Image decoding need not honor an abort signal.
        await page.addInitScript(()=>{
          const decode=HTMLImageElement.prototype.decode;
          HTMLImageElement.prototype.decode=function(){
            if(this.src.includes('/doorway-floor-calibration.webp')){
              return new Promise(resolve=>{window.finishDoorwayImage=resolve;});
            }
            return decode.call(this);
          };
        });
      }
      await page.goto(url.href,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.entrancePreview?.ready,null,{timeout:90000});
      if(stall==='module')assert.ok(intercepted,'the doorway renderer import must still be pending');
      else assert.equal(await page.evaluate(()=>typeof window.finishDoorwayImage),'function');
      assert.deepEqual(await page.evaluate(()=>({
        frame:window.entrancePreview.displayedFrame,buffered:window.entrancePreview.quality.preloaded,
        locked:document.body.hasAttribute('data-journey-locked'),
      })),{frame:334,buffered:true,locked:false});
      await page.evaluate(()=>scrollTo(0,500));
      await page.waitForFunction(()=>window.entrancePreview.displayedFrame>334);
      if(stall==='module'){
        const delivered=page.waitForEvent('requestfinished',request=>request.resourceType()==='script'&&request.url().includes('/assets/entrance-3d/'));
        release();await delivered;
      }else await page.evaluate(()=>window.finishDoorwayImage());
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await page.locator('#doorway-scene').count(),0,'late completion must not restore the overlay');
      console.log(`${engine}: stalled ${stall} allowed the buffered journey to scroll`);
    }finally{release();await page.close();}
  }
}finally{await browser.close();}
