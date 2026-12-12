// Local browser verification only. Fixture rewards service; no real customer OTP or credits.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {withRewardsSite} from '../tests/helpers/rewards-fixture.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SOFACET_PLAYWRIGHT_PATH||'playwright');
// withRewardsSite always starts a NODE_ENV=test child; never enables production placeholders.
process.env.SEARCH_CONTENT_PREVIEW='true';
const dir=process.env.SOFACET_SCREENSHOT_DIR;
if(dir)await mkdir(dir,{recursive:true});
const productPath=process.env.CATALOG_PUBLISHABLE_KEY?'/products/'+(await (await import('../commerce-catalog.mjs')).catalog.read()).products[0].slug:null;
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
try{
 await withRewardsSite(async({origin})=>{
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const context=await browser.newContext({viewport,reducedMotion:'reduce'});const page=await context.newPage();
   const errors=[];page.on('pageerror',err=>errors.push(err.message));
   for(const path of ['/faq','/collections/so-icon','/journal','/returns','/exchange','/buyback','/shipping','/press','/about','/how-coins-work',...(productPath?[productPath]:[])]){
    if(path.startsWith('/collections/')){const probe=await page.request.get(origin+path,{maxRedirects:0});if(probe.status()===307){assert.equal(probe.headers().location,'/about');continue;}}
    const response=await page.goto(origin+path);assert.equal(response.status(),200,path);
    const heading='h1';
    await page.locator(heading).first().waitFor({state:'visible'});await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator('h1').count(),1,path);
    if(path==='/about')assert.equal(await page.locator('.search-collection-links').count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' horizontal overflow');
    if(dir&&['/faq','/about','/collections/so-icon'].includes(path))await page.screenshot({path:dir+'/'+path.replaceAll('/','_')+'-'+viewport.width+'.png',fullPage:false});
   }
   // Inspect the production entrance with a fixture child: no game download on load,
   // and the About anchor stays independent of the Play handler.
   let gameRequests=0;
   await page.route('**/game?loader=parent',route=>{gameRequests++;return route.fulfill({contentType:'text/html',body:'<div id="stage" data-ready="true" aria-busy="false"></div>'});});
   await page.goto(origin+'/');
   assert.equal(await page.locator('[data-brand-footer]').count(),0,'No SEO footer in the full-screen entrance');
   await page.locator('#skip-game').waitFor({state:'visible'});
   assert.equal(gameRequests,0);
   assert.match(await page.locator('#skip-game').getAttribute('href'),/game$/);
   assert.equal(await page.locator('a[href="./about"]').getAttribute('id'),null);
   await page.locator('#skip-game').click();
   await page.waitForFunction(()=>document.getElementById('game-page').getAttribute('src')!==null);
   assert.equal(gameRequests,1);
   assert.deepEqual(errors,[]);
   await context.close();
   const plain=await browser.newContext({viewport,javaScriptEnabled:false});const noJS=await plain.newPage();
   for(const path of ['/about','/how-coins-work','/faq']){await noJS.goto(origin+path);await noJS.locator('h1').first().waitFor({state:'visible'});assert.match(await noJS.locator('body').innerText(),/SO\/FACET/);}
   await plain.close();
  }
 });
 console.log('PASS: desktop/mobile and no-JavaScript public reading pages; no live OTP sent.');
}finally{await browser.close();}
